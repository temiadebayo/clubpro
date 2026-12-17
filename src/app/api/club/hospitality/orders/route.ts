import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { createBarOrder, listPendingOrders } from '@/modules/hospitality/service';

const createSchema = z.object({
  memberUuid: z.string().uuid(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive(),
      })
    )
    .min(1),
  isGuestOrder: z.boolean().optional(),
  guestName: z.string().optional(),
  guestNote: z.string().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      allowReadOnlyTenant: true,
    });
    return jsonOk({ orders: await listPendingOrders(ctx.tenant!.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:order',
    });
    const body = createSchema.parse(await req.json());
    const result = await createBarOrder(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
