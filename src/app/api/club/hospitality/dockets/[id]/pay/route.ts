import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { recordDocketPayment } from '@/modules/hospitality/service';

const schema = z.object({
  amountMinor: z.number().int().positive(),
  method: z.enum(['CASH', 'POS_CARD', 'BANK_TRANSFER']),
  providerReference: z.string().optional(),
  payerName: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'payments:record',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    return jsonOk(await recordDocketPayment(ctx.tenant!.id, actorFromAuth(ctx), id, body), 201);
  } catch (err) {
    return jsonError(err);
  }
}
