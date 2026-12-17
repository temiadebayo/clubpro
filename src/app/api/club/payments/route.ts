import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { listPayments, recordOfflinePayment } from '@/modules/payments/service';

const createSchema = z.object({
  memberUuid: z.string().uuid(),
  obligationType: z.enum(['SUBSCRIPTION', 'HOSPITALITY_BILL', 'OUTSTANDING_BALANCE']),
  obligationId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  method: z.enum(['CASH', 'POS_CARD', 'BANK_TRANSFER']),
  providerReference: z.string().optional(),
  payerName: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'payments',
      permission: 'payments:read',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const payments = await listPayments(ctx.tenant!.id, {
      status: url.searchParams.get('status') || undefined,
      method: url.searchParams.get('method') || undefined,
      obligationType: url.searchParams.get('obligationType') || undefined,
      memberUuid: url.searchParams.get('memberUuid') || undefined,
    });
    return jsonOk({ payments });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'payments',
      permission: 'payments:record',
    });
    const body = createSchema.parse(await req.json());
    const payment = await recordOfflinePayment(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ payment }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
