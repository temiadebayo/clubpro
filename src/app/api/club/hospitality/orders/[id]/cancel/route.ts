import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { cancelOrder } from '@/modules/hospitality/service';

const schema = z.object({ reason: z.string().min(3) });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:order',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk({ order: await cancelOrder(ctx.tenant!.id, actorFromAuth(ctx), id, body.reason) });
  } catch (err) {
    return jsonError(err);
  }
}
