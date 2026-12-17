import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { applySubscriptionAdjustment } from '@/modules/subscriptions/service';

const schema = z.object({
  adjustmentType: z.enum(['EXTEND', 'WAIVE', 'EXEMPT', 'SUSPEND', 'REACTIVATE', 'DISCOUNT']),
  reason: z.string().min(3),
  extendDays: z.number().int().positive().optional(),
  discountMinor: z.number().int().nonnegative().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'subscriptions',
      permission: 'subscriptions:waive',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const subscription = await applySubscriptionAdjustment(
      ctx.tenant!.id,
      actorFromAuth(ctx),
      id,
      body
    );
    return jsonOk({ subscription });
  } catch (err) {
    return jsonError(err);
  }
}
