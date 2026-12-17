import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import {
  assignMemberSubscription,
  listSubscriptions,
  runSubscriptionAndReminderSweep,
} from '@/modules/subscriptions/service';

const assignSchema = z.object({
  memberUuid: z.string().uuid(),
  planId: z.string().uuid(),
  startDate: z.string().optional().transform((s) => (s ? new Date(s) : undefined)),
  expiryDate: z.string().optional().transform((s) => (s ? new Date(s) : undefined)),
  discountOrOverrideMinor: z.number().int().nonnegative().optional(),
  overrideReason: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'subscriptions',
      permission: 'subscriptions:read',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const expiringParam = url.searchParams.get('expiringWithinDays');
    const subscriptions = await listSubscriptions(ctx.tenant!.id, {
      status: url.searchParams.get('status') || undefined,
      expiringWithinDays: expiringParam ? Number(expiringParam) : undefined,
    });
    return jsonOk({ subscriptions });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'subscriptions',
      permission: 'subscriptions:write',
    });
    const body = await req.json();
    if (body && body.action === 'sweep') {
      const result = await runSubscriptionAndReminderSweep(ctx.tenant!.id, actorFromAuth(ctx));
      return jsonOk(result);
    }
    const parsed = assignSchema.parse(body);
    const subscription = await assignMemberSubscription(ctx.tenant!.id, actorFromAuth(ctx), parsed);
    return jsonOk({ subscription }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
