import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { listOutstandingBalances } from '@/modules/hospitality/service';

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const balances = await listOutstandingBalances(
      ctx.tenant!.id,
      url.searchParams.get('memberUuid') || undefined
    );
    return jsonOk({ balances });
  } catch (err) {
    return jsonError(err);
  }
}
