import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { amendDocketLine } from '@/modules/hospitality/service';

const schema = z.object({
  qtyIssued: z.number().int().nonnegative(),
  reason: z.string().min(3),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; lineId: string }> }
) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:issue',
    });
    const { id, lineId } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk(await amendDocketLine(ctx.tenant!.id, actorFromAuth(ctx), id, lineId, body));
  } catch (err) {
    return jsonError(err);
  }
}
