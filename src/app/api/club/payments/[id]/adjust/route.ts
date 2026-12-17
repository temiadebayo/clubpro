import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { createPaymentAdjustment } from '@/modules/payments/service';

const schema = z.object({
  adjustmentType: z.enum(['REFUND', 'REVERSAL']),
  amountMinor: z.number().int().positive(),
  reason: z.string().min(3),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'payments',
      permission: 'payments:refund',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk(await createPaymentAdjustment(ctx.tenant!.id, actorFromAuth(ctx), id, body));
  } catch (err) {
    return jsonError(err);
  }
}
