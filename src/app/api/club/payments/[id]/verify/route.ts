import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { verifyOfflinePayment } from '@/modules/payments/service';

const schema = z.object({ notes: z.string().optional() });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'payments',
      permission: 'payments:verify',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json().catch(() => ({})));
    const result = await verifyOfflinePayment(ctx.tenant!.id, actorFromAuth(ctx), id, body.notes);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
