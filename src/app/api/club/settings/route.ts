import { eq } from 'drizzle-orm';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { withSystemContext } from '@/db';
import { tenantConfigs, tenants } from '@/db/schema/platform';
import { writeAuditLog } from '@/modules/audit/service';

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      allowReadOnlyTenant: true,
    });
    return jsonOk({
      tenant: ctx.tenant,
      config: ctx.tenantConfig,
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'TENANT', permission: 'settings:manage' });
    const body = (await req.json()) as Record<string, unknown>;

    const updated = await withSystemContext(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, ctx.tenant!.id))
        .limit(1);

      const nowIso = new Date().toISOString();
      const nextReminder = body.reminderPolicy
        ? {
            ...(existing.reminderPolicy as Record<string, unknown>),
            ...(body.reminderPolicy as Record<string, unknown>),
            approvedAt:
              (body.reminderPolicy as { approved?: boolean }).approved && !existing.reminderPolicy.approved
                ? nowIso
                : existing.reminderPolicy.approvedAt,
            approvedBy:
              (body.reminderPolicy as { approved?: boolean }).approved && !existing.reminderPolicy.approved
                ? ctx.user.fullName
                : existing.reminderPolicy.approvedBy,
          }
        : existing.reminderPolicy;

      const nextGrace = body.gracePolicy
        ? {
            ...(existing.gracePolicy as Record<string, unknown>),
            ...(body.gracePolicy as Record<string, unknown>),
            approvedAt:
              (body.gracePolicy as { approved?: boolean }).approved && !existing.gracePolicy.approved
                ? nowIso
                : existing.gracePolicy.approvedAt,
            approvedBy:
              (body.gracePolicy as { approved?: boolean }).approved && !existing.gracePolicy.approved
                ? ctx.user.fullName
                : existing.gracePolicy.approvedBy,
          }
        : existing.gracePolicy;

      const nextHospitality = body.hospitalityPolicy
        ? {
            ...(existing.hospitalityPolicy as Record<string, unknown>),
            ...(body.hospitalityPolicy as Record<string, unknown>),
            approvedAt:
              (body.hospitalityPolicy as { approved?: boolean }).approved &&
              !existing.hospitalityPolicy.approved
                ? nowIso
                : existing.hospitalityPolicy.approvedAt,
            approvedBy:
              (body.hospitalityPolicy as { approved?: boolean }).approved &&
              !existing.hospitalityPolicy.approved
                ? ctx.user.fullName
                : existing.hospitalityPolicy.approvedBy,
          }
        : existing.hospitalityPolicy;

      const [saved] = await tx
        .update(tenantConfigs)
        .set({
          branding: body.branding
            ? { ...existing.branding, ...(body.branding as object) }
            : existing.branding,
          membershipPolicy: body.membershipPolicy
            ? { ...existing.membershipPolicy, ...(body.membershipPolicy as object) }
            : existing.membershipPolicy,
          reminderPolicy: nextReminder as typeof existing.reminderPolicy,
          gracePolicy: nextGrace as typeof existing.gracePolicy,
          accessPolicy: body.accessPolicy
            ? { ...existing.accessPolicy, ...(body.accessPolicy as object) }
            : existing.accessPolicy,
          hospitalityPolicy: nextHospitality as typeof existing.hospitalityPolicy,
          paymentPolicy: body.paymentPolicy
            ? { ...existing.paymentPolicy, ...(body.paymentPolicy as object) }
            : existing.paymentPolicy,
          notificationPolicy: body.notificationPolicy
            ? { ...existing.notificationPolicy, ...(body.notificationPolicy as object) }
            : existing.notificationPolicy,
          sessionPolicy: body.sessionPolicy
            ? { ...existing.sessionPolicy, ...(body.sessionPolicy as object) }
            : existing.sessionPolicy,
          updatedAt: new Date(),
        })
        .where(eq(tenantConfigs.tenantId, ctx.tenant!.id))
        .returning();

      if (typeof body.displayName === 'string' && body.displayName.trim()) {
        await tx
          .update(tenants)
          .set({ displayName: body.displayName.trim(), updatedAt: new Date() })
          .where(eq(tenants.id, ctx.tenant!.id));
      }

      await writeAuditLog(tx, {
        tenantId: ctx.tenant!.id,
        actor: actorFromAuth(ctx),
        category: 'CONFIG',
        action: 'TENANT_SETTINGS_UPDATED',
        targetType: 'TENANT_CONFIG',
        targetId: ctx.tenant!.id,
        afterState: { sectionsUpdated: Object.keys(body) },
      });

      return saved;
    });

    return jsonOk({ config: updated });
  } catch (err) {
    return jsonError(err);
  }
}
