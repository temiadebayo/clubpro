import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { getReceiptDetail } from '@/modules/payments/service';

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'payments',
      permission: 'payments:read',
      allowReadOnlyTenant: true,
    });
    const { id } = await context.params;
    return jsonOk(await getReceiptDetail(ctx.tenant!.id, id));
  } catch (err) {
    return jsonError(err);
  }
}
