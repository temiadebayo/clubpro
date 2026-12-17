import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { reopenDocket } from '@/modules/hospitality/service';

const schema = z.object({ reason: z.string().min(3) });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:catalogue',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk({ docket: await reopenDocket(ctx.tenant!.id, actorFromAuth(ctx), id, body.reason) });
  } catch (err) {
    return jsonError(err);
  }
}
