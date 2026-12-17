import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import {
  createSubscriptionPlan,
  listSubscriptionPlans,
  updateSubscriptionPlan,
} from '@/modules/subscriptions/service';

const createSchema = z.object({
  code: z.string().min(2).max(48),
  name: z.string().min(2).max(140),
  categoryId: z.string().uuid().nullable().optional(),
  billingPeriod: z.enum(['ANNUAL', 'SEMI_ANNUAL', 'QUARTERLY', 'MONTHLY']),
  durationDays: z.number().int().positive(),
  feeMinor: z.number().int().nonnegative(),
  renewalRule: z.enum(['EXTEND_FROM_EXPIRY', 'START_FROM_PAYMENT']).optional(),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(2).optional(),
  feeMinor: z.number().int().nonnegative().optional(),
  durationDays: z.number().int().positive().optional(),
  renewalRule: z.enum(['EXTEND_FROM_EXPIRY', 'START_FROM_PAYMENT']).optional(),
  isActive: z.boolean().optional(),
  reason: z.string().min(3),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'subscriptions',
      permission: 'subscriptions:read',
      allowReadOnlyTenant: true,
    });
    return jsonOk({ plans: await listSubscriptionPlans(ctx.tenant!.id) });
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
    const body = createSchema.parse(await req.json());
    const plan = await createSubscriptionPlan(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ plan }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'subscriptions',
      permission: 'subscriptions:write',
    });
    const body = patchSchema.parse(await req.json());
    const plan = await updateSubscriptionPlan(ctx.tenant!.id, actorFromAuth(ctx), body.id, body);
    return jsonOk({ plan });
  } catch (err) {
    return jsonError(err);
  }
}
