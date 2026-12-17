import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { requestBillClosure } from '@/modules/hospitality/service';

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:order',
    });
    const { id } = await context.params;
    return jsonOk({ docket: await requestBillClosure(ctx.tenant!.id, actorFromAuth(ctx), id) });
  } catch (err) {
    return jsonError(err);
  }
}
