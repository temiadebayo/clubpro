import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { confirmAndIssueOrder } from '@/modules/hospitality/service';

const schema = z.object({
  issuedLines: z.array(
    z.object({
      lineId: z.string().uuid(),
      qtyIssued: z.number().int().nonnegative(),
    })
  ),
  targetDocketId: z.string().uuid().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:issue',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk(await confirmAndIssueOrder(ctx.tenant!.id, actorFromAuth(ctx), id, body));
  } catch (err) {
    return jsonError(err);
  }
}
