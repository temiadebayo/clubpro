import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { withTenantContext } from '@/db';
import { payments } from '@/db/schema/payments';
import { triggerSignedSandboxWebhook } from '@/modules/payments/service';

const schema = z.object({
  paymentRef: z.string().min(4),
  outcome: z.enum(['success', 'failed']).default('success'),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'TENANT' });
    const body = schema.parse(await req.json());

    await withTenantContext(ctx.tenant!.id, async (tx) => {
      const [payment] = await tx
        .select({ id: payments.id, memberUuid: payments.memberUuid })
        .from(payments)
        .where(
          and(eq(payments.tenantId, ctx.tenant!.id), eq(payments.paymentRef, body.paymentRef))
        )
        .limit(1);

      if (!payment) {
        throw new AppError(
          'PAYMENT_NOT_FOUND',
          `Payment reference "${body.paymentRef}" not found in this tenant`,
          404
        );
      }

      if (
        ctx.user.role === 'MEMBER' &&
        !ctx.supportSession &&
        payment.memberUuid !== ctx.user.memberUuid
      ) {
        throw new AppError('FORBIDDEN', 'Members can only complete their own payments', 403);
      }
    });

    const result = await triggerSignedSandboxWebhook(body.paymentRef, body.outcome);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
