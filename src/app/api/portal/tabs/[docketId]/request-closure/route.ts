import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { requestBillClosure } from '@/modules/hospitality/service';

export async function POST(_req: Request, context: { params: Promise<{ docketId: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'portal:self',
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile linked to this account', 400);
    }
    const { docketId } = await context.params;
    const docket = await requestBillClosure(
      ctx.tenant!.id,
      actorFromAuth(ctx),
      docketId,
      ctx.user.memberUuid
    );
    return jsonOk({ docket });
  } catch (err) {
    return jsonError(err);
  }
}
