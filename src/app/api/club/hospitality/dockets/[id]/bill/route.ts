import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { generateDocketBill } from '@/modules/hospitality/service';

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:bill',
    });
    const { id } = await context.params;
    return jsonOk(await generateDocketBill(ctx.tenant!.id, actorFromAuth(ctx), id));
  } catch (err) {
    return jsonError(err);
  }
}
