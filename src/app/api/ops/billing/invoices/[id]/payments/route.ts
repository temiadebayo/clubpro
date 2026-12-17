import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { recordSaasPayment } from '@/modules/platform/service';

const schema = z.object({
  amountMinor: z.number().int().positive(),
  method: z.string().min(2),
  notes: z.string().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:billing' });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const result = await recordSaasPayment(actorFromAuth(ctx), id, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
