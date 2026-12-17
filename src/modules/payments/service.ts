import { and, desc, eq } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withSystemContext, withTenantContext } from '@/db';
import {
  payments,
  receipts,
  paymentAdjustments,
  webhookEvents,
  type PaymentObligationType,
} from '@/db/schema/payments';
import { members } from '@/db/schema/membership';
import { tenantConfigs, tenants } from '@/db/schema/platform';
import { outstandingBalances, bills, dockets } from '@/db/schema/hospitality';
import { signWebhookHmacSha512, verifyWebhookHmacSha512 } from '@/lib/crypto';
import { AppError } from '@/lib/errors';
import { generatePaymentRef, generateReceiptRef } from '@/lib/references';
import { formatMoney } from '@/lib/money';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';
import { applyVerifiedSubscriptionPayment } from '@/modules/subscriptions/service';
import { applyVerifiedHospitalityPayment } from '@/modules/hospitality/service';
import { dispatchNotification } from '@/modules/notifications/service';

export function getWebhookSecret(): string {
  return process.env.PAYSTACK_WEBHOOK_SECRET || 'clubpro-sandbox-webhook-secret';
}

export interface GatewayInitializeResult {
  provider: string;
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export async function initializeOnlineCheckout(input: {
  provider: 'SANDBOX' | 'PAYSTACK';
  email: string;
  amountMinor: number;
  paymentRef: string;
  callbackUrl?: string;
}): Promise<GatewayInitializeResult> {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (input.provider === 'PAYSTACK' && paystackSecret) {
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: input.email,
        amount: input.amountMinor,
        reference: input.paymentRef,
        callback_url: input.callbackUrl,
      }),
    });
    if (!res.ok) {
      throw new AppError('GATEWAY_ERROR', `Paystack initialization failed (HTTP ${res.status})`, 502);
    }
    const data = (await res.json()) as {
      data?: { authorization_url: string; access_code: string; reference: string };
    };
    if (!data.data) {
      throw new AppError('GATEWAY_ERROR', 'Invalid response from Paystack', 502);
    }
    return {
      provider: 'PAYSTACK',
      authorizationUrl: data.data.authorization_url,
      accessCode: data.data.access_code,
      reference: data.data.reference,
    };
  }

  return {
    provider: 'SANDBOX',
    authorizationUrl: `/portal/subscription?sandboxPay=${encodeURIComponent(input.paymentRef)}`,
    accessCode: `SBX-${input.paymentRef}`,
    reference: input.paymentRef,
  };
}

async function issueReceiptForPayment(
  tx: DbTx,
  tenantId: string,
  shortCode: string,
  paymentRow: typeof payments.$inferSelect,
  actorUserId: string
) {
  const [existing] = await tx
    .select()
    .from(receipts)
    .where(and(eq(receipts.tenantId, tenantId), eq(receipts.paymentId, paymentRow.id)))
    .limit(1);
  if (existing) return existing;

  const summary =
    paymentRow.obligationType === 'SUBSCRIPTION'
      ? `Club Membership Subscription (${(paymentRow.metadata?.planName as string) || 'Renewal'})`
      : paymentRow.obligationType === 'OUTSTANDING_BALANCE'
      ? `Deferred Balance Settlement (${(paymentRow.metadata?.billRef as string) || paymentRow.obligationId})`
      : `Bar Docket Bill (${(paymentRow.metadata?.docketRef as string) || paymentRow.obligationId})`;

  const [receipt] = await tx
    .insert(receipts)
    .values({
      tenantId,
      receiptRef: generateReceiptRef(shortCode),
      paymentId: paymentRow.id,
      memberUuid: paymentRow.memberUuid,
      obligationType: paymentRow.obligationType,
      obligationSummary: summary,
      amountMinor: paymentRow.amountMinor,
      currency: paymentRow.currency,
      paymentMethod: paymentRow.method,
      issuedByUserId: actorUserId,
    })
    .returning();

  return receipt;
}

async function settleVerifiedPayment(
  tx: DbTx,
  tenantId: string,
  paymentRow: typeof payments.$inferSelect,
  actor: AuditActor
) {
  const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  const receipt = await issueReceiptForPayment(
    tx,
    tenantId,
    tenant?.shortCode ?? 'CLB',
    paymentRow,
    actor.userId
  );

  if (paymentRow.obligationType === 'SUBSCRIPTION') {
    await applyVerifiedSubscriptionPayment(tx, tenantId, paymentRow, actor);
  } else {
    await applyVerifiedHospitalityPayment(tx, tenantId, paymentRow, actor);
  }

  await dispatchNotification(tx, {
    tenantId,
    memberUuid: paymentRow.memberUuid,
    eventCode: 'PAYMENT_RECEIPT',
    channels: ['IN_APP', 'EMAIL'],
    title: `Payment Receipt ${receipt.receiptRef}`,
    body: `Confirmed receipt of ${formatMoney(paymentRow.amountMinor, paymentRow.currency)} (Ref: ${paymentRow.paymentRef}) for ${receipt.obligationSummary}.`,
    entityType: 'RECEIPT',
    entityId: receipt.id,
    idempotencyPrefix: `receipt:${receipt.id}`,
  });

  return receipt;
}

export async function processWebhookEvent(
  provider: 'PAYSTACK' | 'SANDBOX',
  rawBody: string,
  signature: string,
  handleOverride?: DbClientHandle
) {
  const secret = getWebhookSecret();
  const signatureValid = verifyWebhookHmacSha512(rawBody, signature, secret);
  if (!signatureValid) {
    await withSystemContext(async (tx) => {
      await tx.insert(webhookEvents).values({
        provider,
        eventId: `invalid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        eventType: 'INVALID_SIGNATURE',
        signatureValid: false,
        processedStatus: 'FAILED',
        errorMessage: 'HMAC signature verification failed',
        processedAt: new Date(),
      });
    }, handleOverride);
    throw new AppError('INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed', 401);
  }

  let payload: {
    event?: string;
    id?: string;
    data?: { reference?: string; amount?: number; status?: string; id?: string | number };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new AppError('INVALID_PAYLOAD', 'Malformed webhook JSON', 400);
  }

  const eventId = String(payload.id ?? `${payload.event}:${payload.data?.reference}:${payload.data?.id ?? ''}`);
  const paymentRef = payload.data?.reference;
  const eventType = payload.event ?? 'charge.success';

  // Idempotency check (PAY-004)
  const preCheck = await withSystemContext(async (tx) => {
    const [existingEvent] = await tx
      .select()
      .from(webhookEvents)
      .where(and(eq(webhookEvents.provider, provider), eq(webhookEvents.eventId, eventId)))
      .limit(1);
    if (existingEvent) {
      return { duplicate: true, existingEvent };
    }
    if (!paymentRef) {
      throw new AppError('MISSING_REFERENCE', 'Webhook missing payment reference', 400);
    }
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.paymentRef, paymentRef))
      .limit(1);
    return { duplicate: false, payment };
  }, handleOverride);

  if (preCheck.duplicate) {
    return { duplicate: true, processedStatus: 'DUPLICATE_IGNORED' };
  }
  if (!preCheck.payment) {
    throw new AppError('PAYMENT_NOT_FOUND', `No payment found for reference "${paymentRef}"`, 404);
  }

  const targetPayment = preCheck.payment;

  return withTenantContext(
    targetPayment.tenantId,
    async (tx) => {
      // Double-check inside tenant transaction
      const [dup] = await tx
        .select()
        .from(webhookEvents)
        .where(and(eq(webhookEvents.provider, provider), eq(webhookEvents.eventId, eventId)))
        .limit(1);
      if (dup) {
        return { duplicate: true, processedStatus: 'DUPLICATE_IGNORED' };
      }

      const [freshPayment] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.tenantId, targetPayment.tenantId), eq(payments.id, targetPayment.id)))
        .limit(1);

      if (!freshPayment) throw new AppError('PAYMENT_NOT_FOUND', 'Payment not found', 404);

      if (eventType !== 'charge.success' || payload.data?.status === 'failed') {
        await tx
          .update(payments)
          .set({ status: 'FAILED', updatedAt: new Date() })
          .where(eq(payments.id, freshPayment.id));
        await tx.insert(webhookEvents).values({
          tenantId: freshPayment.tenantId,
          provider,
          eventId,
          eventType,
          paymentRef,
          signatureValid: true,
          processedStatus: 'PROCESSED',
          processedAt: new Date(),
        });
        return { duplicate: false, status: 'FAILED' };
      }

      if (freshPayment.status === 'VERIFIED') {
        await tx.insert(webhookEvents).values({
          tenantId: freshPayment.tenantId,
          provider,
          eventId,
          eventType,
          paymentRef,
          signatureValid: true,
          processedStatus: 'DUPLICATE_IGNORED',
          processedAt: new Date(),
        });
        return { duplicate: true, processedStatus: 'DUPLICATE_IGNORED' };
      }

      const [verified] = await tx
        .update(payments)
        .set({
          status: 'VERIFIED',
          verifiedAt: new Date(),
          verificationSource: provider === 'SANDBOX' ? 'SANDBOX_WEBHOOK' : 'WEBHOOK',
          providerReference: String(payload.data?.id ?? paymentRef),
          updatedAt: new Date(),
        })
        .where(eq(payments.id, freshPayment.id))
        .returning();

      const webhookActor: AuditActor = {
        userId: freshPayment.recordedByUserId,
        name: `${provider} Webhook`,
        role: 'SYSTEM_WEBHOOK',
      };

      const receipt = await settleVerifiedPayment(tx, freshPayment.tenantId, verified, webhookActor);

      await tx.insert(webhookEvents).values({
        tenantId: freshPayment.tenantId,
        provider,
        eventId,
        eventType,
        paymentRef,
        signatureValid: true,
        processedStatus: 'PROCESSED',
        processedAt: new Date(),
      });

      await writeAuditLog(tx, {
        tenantId: freshPayment.tenantId,
        actor: webhookActor,
        category: 'PAYMENT',
        action: 'ONLINE_PAYMENT_VERIFIED',
        targetType: 'PAYMENT',
        targetId: verified.id,
        targetLabel: `${verified.paymentRef} -> ${receipt.receiptRef}`,
        afterState: { amountMinor: verified.amountMinor, provider },
      });

      return {
        duplicate: false,
        status: 'VERIFIED',
        payment: verified,
        receipt,
      };
    },
    handleOverride
  );
}

export async function triggerSignedSandboxWebhook(
  paymentRef: string,
  outcome: 'success' | 'failed' = 'success',
  handleOverride?: DbClientHandle
) {
  const payload = JSON.stringify({
    event: outcome === 'success' ? 'charge.success' : 'charge.failed',
    id: `sbx-evt-${paymentRef}-${outcome}`,
    data: {
      reference: paymentRef,
      status: outcome,
      id: `sbx-tx-${Date.now()}`,
    },
  });
  const sig = signWebhookHmacSha512(payload, getWebhookSecret());
  return processWebhookEvent('SANDBOX', payload, sig, handleOverride);
}

export async function recordOfflinePayment(
  tenantId: string,
  actor: AuditActor,
  input: {
    memberUuid: string;
    obligationType: PaymentObligationType;
    obligationId: string;
    amountMinor: number;
    method: 'CASH' | 'POS_CARD' | 'BANK_TRANSFER';
    providerReference?: string;
    payerName?: string;
    notes?: string;
    idempotencyKey?: string;
  },
  handleOverride?: DbClientHandle
) {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('INVALID_AMOUNT', 'Payment amount must be a positive integer', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      if (input.idempotencyKey) {
        const [dup] = await tx
          .select()
          .from(payments)
          .where(and(eq(payments.tenantId, tenantId), eq(payments.idempotencyKey, input.idempotencyKey)))
          .limit(1);
        if (dup) return dup;
      }

      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberUuid)))
        .limit(1);
      if (!member || !tenant) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const metadata: Record<string, unknown> = {};
      if (input.obligationType === 'OUTSTANDING_BALANCE') {
        const [ob] = await tx
          .select()
          .from(outstandingBalances)
          .where(and(eq(outstandingBalances.tenantId, tenantId), eq(outstandingBalances.id, input.obligationId)))
          .limit(1);
        if (!ob) throw new AppError('NOT_FOUND', 'Outstanding balance not found', 404);
        const [b] = await tx.select().from(bills).where(eq(bills.id, ob.billId)).limit(1);
        metadata.billRef = b?.billRef;
        metadata.docketId = ob.docketId;
      } else if (input.obligationType === 'HOSPITALITY_BILL') {
        const [b] = await tx
          .select()
          .from(bills)
          .where(and(eq(bills.tenantId, tenantId), eq(bills.id, input.obligationId)))
          .limit(1);
        if (!b) throw new AppError('NOT_FOUND', 'Hospitality bill not found', 404);
        const [d] = await tx.select().from(dockets).where(eq(dockets.id, b.docketId)).limit(1);
        metadata.billRef = b.billRef;
        metadata.docketRef = d?.docketRef;
        await tx
          .update(dockets)
          .set({ status: 'PAYMENT_VERIFICATION', updatedAt: new Date() })
          .where(eq(dockets.id, b.docketId));
      }

      const [payment] = await tx
        .insert(payments)
        .values({
          tenantId,
          paymentRef: generatePaymentRef(tenant.shortCode),
          memberUuid: member.id,
          obligationType: input.obligationType,
          obligationId: input.obligationId,
          amountMinor: input.amountMinor,
          currency: tenant.currency,
          method: input.method,
          provider: 'OFFLINE',
          providerReference: input.providerReference ?? null,
          payerName: input.payerName ?? `${member.firstName} ${member.lastName}`,
          status: 'PENDING',
          idempotencyKey: input.idempotencyKey ?? null,
          recordedByUserId: actor.userId,
          notes: input.notes ?? null,
          metadata,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'PAYMENT',
        action: 'OFFLINE_PAYMENT_RECORDED',
        targetType: 'PAYMENT',
        targetId: payment.id,
        targetLabel: `${payment.paymentRef} (${member.memberId})`,
        afterState: {
          amountMinor: payment.amountMinor,
          method: payment.method,
          obligationType: payment.obligationType,
          status: 'PENDING',
        },
      });

      return payment;
    },
    handleOverride
  );
}

export async function verifyOfflinePayment(
  tenantId: string,
  actor: AuditActor,
  paymentId: string,
  notes?: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);
      const [payment] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.tenantId, tenantId), eq(payments.id, paymentId)))
        .limit(1);
      if (!payment) throw new AppError('NOT_FOUND', 'Payment record not found', 404);
      if (payment.status !== 'PENDING' && payment.status !== 'INITIATED') {
        throw new AppError('INVALID_PAYMENT_STATE', `Payment is already ${payment.status}`, 409);
      }

      // Enforce separation of duties when hospitality dual control is active (HOS-013 / Section 4.2)
      if (
        payment.obligationType !== 'SUBSCRIPTION' &&
        cfg?.hospitalityPolicy?.requireDualControlPaymentVerification &&
        payment.recordedByUserId === actor.userId &&
        actor.role !== 'CLUB_ADMIN'
      ) {
        throw new AppError(
          'DUAL_CONTROL_REQUIRED',
          'Payment verification requires a separate finance/admin verifier from the staff member who recorded it.',
          403
        );
      }

      const [verified] = await tx
        .update(payments)
        .set({
          status: 'VERIFIED',
          verifiedByUserId: actor.userId,
          verifiedAt: new Date(),
          verificationSource: 'FINANCE_VERIFICATION',
          notes: notes ? `${payment.notes ? `${payment.notes} | ` : ''}${notes}` : payment.notes,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id))
        .returning();

      const receipt = await settleVerifiedPayment(tx, tenantId, verified, actor);

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'PAYMENT',
        action: 'PAYMENT_VERIFIED',
        targetType: 'PAYMENT',
        targetId: verified.id,
        targetLabel: `${verified.paymentRef} -> ${receipt.receiptRef}`,
        reason: notes ?? 'Verified by finance/administration',
        beforeState: { status: payment.status },
        afterState: { status: 'VERIFIED', receiptRef: receipt.receiptRef },
      });

      return { payment: verified, receipt };
    },
    handleOverride
  );
}

export async function createPaymentAdjustment(
  tenantId: string,
  actor: AuditActor,
  paymentId: string,
  input: {
    adjustmentType: 'REFUND' | 'REVERSAL';
    amountMinor: number;
    reason: string;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required for refunds and reversals', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [payment] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.tenantId, tenantId), eq(payments.id, paymentId)))
        .limit(1);
      if (!payment) throw new AppError('NOT_FOUND', 'Payment not found', 404);
      if (payment.status !== 'VERIFIED') {
        throw new AppError('INVALID_STATE', 'Only VERIFIED payments can be refunded or reversed', 409);
      }

      const nextStatus = input.adjustmentType === 'REFUND' ? 'REFUNDED' : 'REVERSED';
      const [updatedPayment] = await tx
        .update(payments)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(payments.id, payment.id))
        .returning();

      const [adjustment] = await tx
        .insert(paymentAdjustments)
        .values({
          tenantId,
          paymentId: payment.id,
          adjustmentType: input.adjustmentType,
          amountMinor: input.amountMinor,
          reason: input.reason.trim(),
          actorUserId: actor.userId,
          approvedByUserId: actor.userId,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'PAYMENT',
        action: `PAYMENT_${input.adjustmentType}`,
        targetType: 'PAYMENT',
        targetId: payment.id,
        targetLabel: payment.paymentRef,
        reason: input.reason.trim(),
        beforeState: { status: 'VERIFIED' },
        afterState: { status: nextStatus, amountMinor: input.amountMinor },
      });

      return { payment: updatedPayment, adjustment };
    },
    handleOverride
  );
}

export async function listPayments(
  tenantId: string,
  filters?: { status?: string; method?: string; obligationType?: string; memberUuid?: string },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const rows = await tx
        .select()
        .from(payments)
        .where(
          filters?.memberUuid
            ? and(eq(payments.tenantId, tenantId), eq(payments.memberUuid, filters.memberUuid))
            : eq(payments.tenantId, tenantId)
        )
        .orderBy(desc(payments.createdAt));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const allReceipts = await tx.select().from(receipts).where(eq(receipts.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const receiptByPayment = new Map(allReceipts.map((r) => [r.paymentId, r]));

      return rows
        .filter((p) => {
          if (filters?.status && p.status !== filters.status) return false;
          if (filters?.method && p.method !== filters.method) return false;
          if (filters?.obligationType && p.obligationType !== filters.obligationType) return false;
          return true;
        })
        .map((p) => {
          const m = memberMap.get(p.memberUuid);
          const r = receiptByPayment.get(p.id);
          return {
            ...p,
            memberId: m?.memberId ?? '',
            memberName: m ? `${m.firstName} ${m.lastName}` : '',
            receiptId: r?.id ?? null,
            receiptRef: r?.receiptRef ?? null,
          };
        });
    },
    handleOverride
  );
}

export async function getReceiptDetail(
  tenantId: string,
  receiptId: string,
  memberUuidRestriction?: string | null,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [receipt] = await tx
        .select()
        .from(receipts)
        .where(and(eq(receipts.tenantId, tenantId), eq(receipts.id, receiptId)))
        .limit(1);
      if (!receipt) throw new AppError('NOT_FOUND', 'Receipt not found', 404);
      if (memberUuidRestriction && receipt.memberUuid !== memberUuidRestriction) {
        throw new AppError('FORBIDDEN', 'Members can only access their own receipts', 403);
      }
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [member] = await tx.select().from(members).where(eq(members.id, receipt.memberUuid)).limit(1);
      const [payment] = await tx.select().from(payments).where(eq(payments.id, receipt.paymentId)).limit(1);

      return {
        receipt,
        tenant: tenant
          ? { displayName: tenant.displayName, legalName: tenant.legalName, currency: tenant.currency }
          : null,
        member: member
          ? { memberId: member.memberId, fullName: `${member.firstName} ${member.lastName}`, email: member.email }
          : null,
        payment: payment ?? null,
      };
    },
    handleOverride
  );
}
