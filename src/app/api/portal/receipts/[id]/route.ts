import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { getReceiptDetail } from '@/modules/payments/service';

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'member_portal',
      permission: 'portal:self',
      allowReadOnlyTenant: true,
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile linked to this account', 400);
    }
    const { id } = await context.params;
    return jsonOk(await getReceiptDetail(ctx.tenant!.id, id, ctx.user.memberUuid));
  } catch (err) {
    return jsonError(err);
  }
}
