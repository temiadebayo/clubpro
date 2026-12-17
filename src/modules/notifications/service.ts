import { and, desc, eq } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withTenantContext } from '@/db';
import { notifications, notificationTemplates } from '@/db/schema/notifications';
import { tenantConfigs } from '@/db/schema/platform';
import { members } from '@/db/schema/membership';
import { AppError } from '@/lib/errors';

export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS';

export interface NotificationDeliveryResult {
  status: 'DELIVERED' | 'SENT' | 'FAILED';
  providerReference?: string;
  errorMessage?: string;
}

export interface ChannelAdapter {
  send(payload: {
    to: string;
    title: string;
    body: string;
    senderName?: string;
  }): Promise<NotificationDeliveryResult>;
}

class InAppAdapter implements ChannelAdapter {
  async send(): Promise<NotificationDeliveryResult> {
    return {
      status: 'DELIVERED',
      providerReference: `INAPP-${Date.now()}`,
    };
  }
}

class EmailAdapter implements ChannelAdapter {
  async send(payload: {
    to: string;
    title: string;
    body: string;
    senderName?: string;
  }): Promise<NotificationDeliveryResult> {
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: `${payload.senderName || 'Club Pro'} <onboarding@resend.dev>`,
            to: [payload.to],
            subject: payload.title,
            text: payload.body,
          }),
        });
        if (!res.ok) {
          return {
            status: 'FAILED',
            errorMessage: `Resend HTTP ${res.status}`,
          };
        }
        const json = (await res.json()) as { id?: string };
        return {
          status: 'SENT',
          providerReference: json.id ?? `RESEND-${Date.now()}`,
        };
      } catch (err) {
        return {
          status: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Email adapter error',
        };
      }
    }
    return {
      status: 'DELIVERED',
      providerReference: `SANDBOX-EMAIL-${Date.now()}`,
    };
  }
}

class SmsAdapter implements ChannelAdapter {
  async send(payload: {
    to: string;
    title: string;
    body: string;
    senderName?: string;
  }): Promise<NotificationDeliveryResult> {
    const apiKey = process.env.TERMII_API_KEY;
    if (apiKey) {
      try {
        const res = await fetch('https://api.ng.termii.com/api/sms/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: payload.to,
            from: payload.senderName || 'ClubPro',
            sms: `${payload.title}: ${payload.body}`.slice(0, 300),
            type: 'plain',
            channel: 'generic',
            api_key: apiKey,
          }),
        });
        if (!res.ok) {
          return { status: 'FAILED', errorMessage: `Termii HTTP ${res.status}` };
        }
        const json = (await res.json()) as { message_id?: string };
        return {
          status: 'SENT',
          providerReference: json.message_id ?? `TERMII-${Date.now()}`,
        };
      } catch (err) {
        return {
          status: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'SMS adapter error',
        };
      }
    }
    return {
      status: 'DELIVERED',
      providerReference: `SANDBOX-SMS-${Date.now()}`,
    };
  }
}

const CHANNEL_ADAPTERS: Record<NotificationChannel, ChannelAdapter> = {
  IN_APP: new InAppAdapter(),
  EMAIL: new EmailAdapter(),
  SMS: new SmsAdapter(),
};

export interface DispatchNotificationInput {
  tenantId: string;
  recipientUserId?: string | null;
  memberUuid?: string | null;
  recipientAddress?: string | null;
  eventCode: string;
  channels?: NotificationChannel[];
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
  idempotencyPrefix?: string;
}

export async function dispatchNotification(tx: DbTx, input: DispatchNotificationInput) {
  const [cfg] = await tx
    .select()
    .from(tenantConfigs)
    .where(eq(tenantConfigs.tenantId, input.tenantId))
    .limit(1);

  const enabledChannels = cfg?.notificationPolicy?.enabledChannels ?? ['IN_APP', 'EMAIL'];
  const requestedChannels = input.channels ?? ['IN_APP'];

  let memberPrefs = { inApp: true, email: true, sms: false };
  let memberEmail: string | null = null;
  let memberPhone: string | null = null;
  if (input.memberUuid) {
    const [m] = await tx
      .select()
      .from(members)
      .where(and(eq(members.tenantId, input.tenantId), eq(members.id, input.memberUuid)))
      .limit(1);
    if (m) {
      memberPrefs = m.notificationPreferences ?? memberPrefs;
      memberEmail = m.email;
      memberPhone = m.phone;
    }
  }

  const created = [];
  for (const channel of requestedChannels) {
    if (!enabledChannels.includes(channel)) {
      continue;
    }

    const idempotencyKey = input.idempotencyPrefix
      ? `${input.tenantId}:${input.idempotencyPrefix}:${channel}`
      : null;

    if (idempotencyKey) {
      const [existing] = await tx
        .select()
        .from(notifications)
        .where(eq(notifications.idempotencyKey, idempotencyKey))
        .limit(1);
      if (existing) {
        created.push(existing);
        continue;
      }
    }

    // Check consent/contact preference (NTF-005)
    const prefAllowed =
      channel === 'IN_APP'
        ? memberPrefs.inApp
        : channel === 'EMAIL'
        ? memberPrefs.email
        : memberPrefs.sms;

    const targetAddress =
      input.recipientAddress ||
      (channel === 'EMAIL' ? memberEmail : channel === 'SMS' ? memberPhone : input.memberUuid || input.recipientUserId || 'in-app');

    // Optional template override
    const [tpl] = await tx
      .select()
      .from(notificationTemplates)
      .where(
        and(
          eq(notificationTemplates.tenantId, input.tenantId),
          eq(notificationTemplates.eventCode, input.eventCode),
          eq(notificationTemplates.channel, channel),
          eq(notificationTemplates.isActive, true)
        )
      )
      .limit(1);

    const finalTitle = tpl ? tpl.subjectTemplate.replace('{{title}}', input.title) : input.title;
    const finalBody = tpl ? tpl.bodyTemplate.replace('{{body}}', input.body) : input.body;

    if (!prefAllowed || !targetAddress) {
      const [skipped] = await tx
        .insert(notifications)
        .values({
          tenantId: input.tenantId,
          recipientUserId: input.recipientUserId ?? null,
          memberUuid: input.memberUuid ?? null,
          recipientAddress: targetAddress || 'unavailable',
          eventCode: input.eventCode,
          channel,
          title: finalTitle,
          body: finalBody,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          idempotencyKey,
          deliveryStatus: 'SKIPPED_PREFERENCE',
          errorMessage: !prefAllowed ? 'Opted out by member contact preferences' : 'Missing contact address',
        })
        .returning();
      created.push(skipped);
      continue;
    }

    const result = await CHANNEL_ADAPTERS[channel].send({
      to: targetAddress,
      title: finalTitle,
      body: finalBody,
      senderName:
        channel === 'SMS'
          ? cfg?.notificationPolicy?.smsSenderId
          : cfg?.notificationPolicy?.emailSenderName,
    });

    const [inserted] = await tx
      .insert(notifications)
      .values({
        tenantId: input.tenantId,
        recipientUserId: input.recipientUserId ?? null,
        memberUuid: input.memberUuid ?? null,
        recipientAddress: targetAddress,
        eventCode: input.eventCode,
        channel,
        title: finalTitle,
        body: finalBody,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        idempotencyKey,
        deliveryStatus: result.status,
        providerReference: result.providerReference ?? null,
        errorMessage: result.errorMessage ?? null,
        sentAt: result.status === 'FAILED' ? null : new Date(),
      })
      .returning();

    created.push(inserted);
  }
  return created;
}

export async function listTenantNotifications(
  tenantId: string,
  filters?: { memberUuid?: string; channel?: string; limit?: number },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const rows = await tx
        .select()
        .from(notifications)
        .where(
          filters?.memberUuid
            ? and(eq(notifications.tenantId, tenantId), eq(notifications.memberUuid, filters.memberUuid))
            : eq(notifications.tenantId, tenantId)
        )
        .orderBy(desc(notifications.createdAt))
        .limit(filters?.limit ?? 100);
      return filters?.channel ? rows.filter((r) => r.channel === filters.channel) : rows;
    },
    handleOverride
  );
}

export async function markNotificationRead(
  tenantId: string,
  notificationId: string,
  memberUuid?: string | null,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const conditions = [eq(notifications.tenantId, tenantId), eq(notifications.id, notificationId)];
      if (memberUuid) {
        conditions.push(eq(notifications.memberUuid, memberUuid));
      }
      const [updated] = await tx
        .update(notifications)
        .set({ readAt: new Date() })
        .where(and(...conditions))
        .returning();
      if (!updated) throw new AppError('NOT_FOUND', 'Notification not found', 404);
      return updated;
    },
    handleOverride
  );
}

export async function retryNotification(
  tenantId: string,
  notificationId: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(notifications)
        .where(and(eq(notifications.tenantId, tenantId), eq(notifications.id, notificationId)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Notification not found', 404);
      const channel = existing.channel as NotificationChannel;
      const result = await CHANNEL_ADAPTERS[channel].send({
        to: existing.recipientAddress,
        title: existing.title,
        body: existing.body,
      });
      const [updated] = await tx
        .update(notifications)
        .set({
          deliveryStatus: result.status,
          providerReference: result.providerReference ?? existing.providerReference,
          errorMessage: result.errorMessage ?? null,
          sentAt: result.status === 'FAILED' ? null : new Date(),
        })
        .where(eq(notifications.id, existing.id))
        .returning();
      return updated;
    },
    handleOverride
  );
}
