import { and, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withPlatformContext, withTenantContext } from '@/db';
import { auditLogs, type AuditCategory } from '@/db/schema/audit';

export interface AuditActor {
  userId: string;
  name: string;
  role: string;
  supportSessionId?: string | null;
  ipAddress?: string | null;
}

export interface WriteAuditEntry {
  tenantId: string | null;
  actor: AuditActor;
  category: AuditCategory;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel?: string | null;
  reason?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

export async function writeAuditLog(tx: DbTx, entry: WriteAuditEntry) {
  const [row] = await tx
    .insert(auditLogs)
    .values({
      tenantId: entry.tenantId,
      actorUserId: entry.actor.userId,
      actorName: entry.actor.name,
      actorRole: entry.actor.role,
      supportSessionId: entry.actor.supportSessionId ?? null,
      category: entry.category,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      targetLabel: entry.targetLabel ?? null,
      reason: entry.reason ?? null,
      beforeState: entry.beforeState ?? null,
      afterState: entry.afterState ?? null,
      ipAddress: entry.actor.ipAddress ?? null,
    })
    .returning();
  return row;
}

export interface AuditQueryFilters {
  category?: AuditCategory;
  action?: string;
  targetType?: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

export async function queryTenantAuditLogs(
  tenantId: string,
  filters: AuditQueryFilters = {},
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const conditions: SQL[] = [eq(auditLogs.tenantId, tenantId)];
      if (filters.category) conditions.push(eq(auditLogs.category, filters.category));
      if (filters.action) conditions.push(eq(auditLogs.action, filters.action));
      if (filters.targetType) conditions.push(eq(auditLogs.targetType, filters.targetType));
      if (filters.from) conditions.push(gte(auditLogs.createdAt, filters.from));
      if (filters.to) conditions.push(lte(auditLogs.createdAt, filters.to));

      return tx
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(filters.limit ?? 150);
    },
    handleOverride
  );
}

export async function queryPlatformAuditLogs(
  filters: AuditQueryFilters = {},
  handleOverride?: DbClientHandle
) {
  return withPlatformContext(async (tx) => {
    const conditions: SQL[] = [];
    if (filters.category) conditions.push(eq(auditLogs.category, filters.category));
    if (filters.action) conditions.push(eq(auditLogs.action, filters.action));
    if (filters.from) conditions.push(gte(auditLogs.createdAt, filters.from));
    if (filters.to) conditions.push(lte(auditLogs.createdAt, filters.to));

    return tx
      .select()
      .from(auditLogs)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(filters.limit ?? 150);
  }, handleOverride);
}
