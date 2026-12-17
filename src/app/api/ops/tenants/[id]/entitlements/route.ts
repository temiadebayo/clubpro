import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { updateTenantEntitlements } from '@/modules/platform/service';
import type { ModuleKey } from '@/db/schema/platform';

const schema = z.object({
  planCode: z.enum(['CORE', 'PROFESSIONAL', 'ENTERPRISE']).optional(),
  enabledModules: z.array(z.string()).optional(),
  maxMembers: z.number().int().positive().optional(),
  maxStaff: z.number().int().positive().optional(),
  supportTier: z.string().optional(),
  reason: z.string().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:tenants' });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const updated = await updateTenantEntitlements(actorFromAuth(ctx), id, {
      ...body,
      enabledModules: body.enabledModules as ModuleKey[] | undefined,
    });
    return jsonOk({ tenant: updated });
  } catch (err) {
    return jsonError(err);
  }
}
