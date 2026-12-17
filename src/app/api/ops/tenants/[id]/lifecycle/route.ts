import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { transitionTenantLifecycle } from '@/modules/platform/service';

const schema = z.object({
  lifecycleStatus: z.enum([
    'PROVISIONING',
    'PILOT_TRIAL',
    'ACTIVE',
    'PAST_DUE',
    'RESTRICTED',
    'SUSPENDED',
    'OFFBOARDING',
    'ARCHIVED',
  ]),
  reason: z.string().min(3),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:tenants' });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const updated = await transitionTenantLifecycle(
      actorFromAuth(ctx),
      id,
      body.lifecycleStatus,
      body.reason
    );
    return jsonOk({ tenant: updated });
  } catch (err) {
    return jsonError(err);
  }
}
