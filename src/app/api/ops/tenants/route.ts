import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { listSaasPlans, listTenants, provisionTenant } from '@/modules/platform/service';
import type { ModuleKey } from '@/db/schema/platform';

const createTenantSchema = z.object({
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  shortCode: z.string().min(2).max(16).regex(/^[A-Za-z0-9]+$/),
  legalName: z.string().min(2),
  displayName: z.string().min(2),
  planCode: z.enum(['CORE', 'PROFESSIONAL', 'ENTERPRISE']),
  lifecycleStatus: z.enum(['PROVISIONING', 'PILOT_TRIAL', 'ACTIVE']).optional(),
  enabledModules: z.array(z.string()).optional(),
  timezone: z.string().optional(),
  currency: z.string().optional(),
  primaryContactName: z.string().min(2),
  primaryContactEmail: z.string().email(),
  primaryContactPhone: z.string().min(5),
  billingContactEmail: z.string().email().optional(),
  initialAdminEmail: z.string().email(),
  initialAdminName: z.string().min(2),
  initialAdminPassword: z.string().min(8),
});

export async function GET() {
  try {
    await requireAuth({ scope: 'PLATFORM', permission: 'platform:ops' });
    const [tenants, plans] = await Promise.all([listTenants(), listSaasPlans()]);
    return jsonOk({ tenants, plans });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:tenants' });
    const body = createTenantSchema.parse(await req.json());
    const result = await provisionTenant(actorFromAuth(ctx), {
      ...body,
      enabledModules: body.enabledModules as ModuleKey[] | undefined,
    });
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
