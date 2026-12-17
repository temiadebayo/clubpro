import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { listDockets } from '@/modules/hospitality/service';

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const dockets = await listDockets(ctx.tenant!.id, {
      status: url.searchParams.get('status') || undefined,
      memberUuid: url.searchParams.get('memberUuid') || undefined,
    });
    return jsonOk({ dockets });
  } catch (err) {
    return jsonError(err);
  }
}
