import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { queryTenantAuditLogs } from '@/modules/audit/service';
import type { AuditCategory } from '@/db/schema/audit';

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      permission: 'audit:read',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const category = (url.searchParams.get('category') || undefined) as AuditCategory | undefined;
    const action = url.searchParams.get('action') || undefined;
    const logs = await queryTenantAuditLogs(ctx.tenant!.id, { category, action, limit: 200 });
    return jsonOk({ logs });
  } catch (err) {
    return jsonError(err);
  }
}
