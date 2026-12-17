import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { getMemberDetail } from '@/modules/membership/service';
import { listSubscriptionPlans } from '@/modules/subscriptions/service';
import { listDockets, listOutstandingBalances } from '@/modules/hospitality/service';
import { listTenantNotifications } from '@/modules/notifications/service';

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'member_portal',
      permission: 'portal:self',
      allowReadOnlyTenant: true,
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile is linked to this portal account', 400);
    }

    const detail = await getMemberDetail(ctx.tenant!.id, ctx.user.memberUuid);
    const plans = await listSubscriptionPlans(ctx.tenant!.id);
    const notifications = await listTenantNotifications(ctx.tenant!.id, {
      memberUuid: ctx.user.memberUuid,
    });

    const hospitalityEnabled = ctx.tenant!.enabledModules.includes('hospitality');
    const accessEnabled = ctx.tenant!.enabledModules.includes('access_control');

    const dockets = hospitalityEnabled
      ? await listDockets(ctx.tenant!.id, { memberUuid: ctx.user.memberUuid })
      : [];
    const balances = hospitalityEnabled
      ? await listOutstandingBalances(ctx.tenant!.id, ctx.user.memberUuid)
      : [];

    return jsonOk({
      tenant: ctx.tenant,
      branding: ctx.tenantConfig?.branding ?? null,
      membershipPolicy: ctx.tenantConfig?.membershipPolicy ?? null,
      hospitalityEnabled,
      accessEnabled,
      ...detail,
      availablePlans: plans.filter((p) => p.isActive),
      dockets,
      outstandingBalances: balances,
      notifications,
    });
  } catch (err) {
    return jsonError(err);
  }
}
