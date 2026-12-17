import { desc, eq } from 'drizzle-orm';
import { type DbClientHandle, withPlatformContext, withTenantContext } from '@/db';
import { accessSyncEvents } from '@/db/schema/access';
import { notifications } from '@/db/schema/notifications';
import { tenants } from '@/db/schema/platform';
import { runSubscriptionAndReminderSweep } from '@/modules/subscriptions/service';
import { retryAccessSyncEvent } from '@/modules/access/service';
import { retryNotification } from '@/modules/notifications/service';
import type { AuditActor } from '@/modules/audit/service';

export async function getPlatformJobsStatus(handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    const failedSyncs = await tx
      .select()
      .from(accessSyncEvents)
      .where(eq(accessSyncEvents.status, 'FAILED'))
      .orderBy(desc(accessSyncEvents.createdAt))
      .limit(50);
    const failedNotifs = await tx
      .select()
      .from(notifications)
      .where(eq(notifications.deliveryStatus, 'FAILED'))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    const allTenants = await tx
      .select({ id: tenants.id, displayName: tenants.displayName, slug: tenants.slug })
      .from(tenants);
    const tenantMap = new Map(allTenants.map((t) => [t.id, t]));

    return {
      failedSyncs: failedSyncs.map((s) => ({
        ...s,
        tenantName: tenantMap.get(s.tenantId)?.displayName ?? '',
      })),
      failedNotifications: failedNotifs.map((n) => ({
        ...n,
        tenantName: tenantMap.get(n.tenantId)?.displayName ?? '',
      })),
    };
  }, handleOverride);
}

export async function runTenantMaintenanceJobs(
  tenantId: string,
  actor: AuditActor,
  handleOverride?: DbClientHandle
) {
  const sweepResult = await runSubscriptionAndReminderSweep(tenantId, actor, new Date(), handleOverride);

  const retriedSyncs: Array<{ id: string; status: string }> = [];
  const pendingFailures = await withTenantContext(
    tenantId,
    async (tx) => {
      return tx
        .select()
        .from(accessSyncEvents)
        .where(eq(accessSyncEvents.status, 'FAILED'));
    },
    handleOverride
  );
  for (const ev of pendingFailures) {
    if (ev.attemptCount < ev.maxAttempts) {
      const updated = await retryAccessSyncEvent(tenantId, actor, ev.id, handleOverride);
      retriedSyncs.push({ id: updated.id, status: updated.status });
    }
  }

  const retriedNotifs: Array<{ id: string; status: string }> = [];
  const failedNotifs = await withTenantContext(
    tenantId,
    async (tx) => {
      return tx
        .select()
        .from(notifications)
        .where(eq(notifications.deliveryStatus, 'FAILED'));
    },
    handleOverride
  );
  for (const n of failedNotifs) {
    const updated = await retryNotification(tenantId, n.id, handleOverride);
    retriedNotifs.push({ id: updated.id, status: updated.deliveryStatus });
  }

  return {
    subscriptionSweep: sweepResult,
    retriedSyncs,
    retriedNotifications: retriedNotifs,
  };
}
