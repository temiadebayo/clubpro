import { z } from 'zod';
import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { initiateSubscriptionRenewal } from '@/modules/subscriptions/service';
import { initializeOnlineCheckout } from '@/modules/payments/service';

const schema = z.object({
  planId: z.string().uuid().optional(),
  method: z.enum(['ONLINE_GATEWAY', 'BANK_TRANSFER']).default('ONLINE_GATEWAY'),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'member_portal',
      permission: 'portal:self',
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile linked to this account', 400);
    }
    const body = schema.parse(await req.json().catch(() => ({})));
    const init = await initiateSubscriptionRenewal(
      ctx.tenant!.id,
      actorFromAuth(ctx),
      ctx.user.memberUuid,
      { planId: body.planId, method: body.method }
    );

    let checkout = null;
    if (body.method === 'ONLINE_GATEWAY') {
      checkout = await initializeOnlineCheckout({
        provider: ctx.tenantConfig?.paymentPolicy?.gatewayProvider ?? 'SANDBOX',
        email: ctx.user.email,
        amountMinor: init.applicableFeeMinor,
        paymentRef: init.payment.paymentRef,
      });
    }

    return jsonOk({ ...init, checkout }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
