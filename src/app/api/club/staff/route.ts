import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { createTenantStaff, listTenantStaff } from '@/modules/iam/service';
import type { UserRole } from '@/db/schema/iam';

const createSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  password: z.string().min(8),
  role: z.string().min(2),
  customPermissions: z
    .object({
      grant: z.array(z.string()),
      revoke: z.array(z.string()),
    })
    .optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      permission: 'staff:manage',
      allowReadOnlyTenant: true,
    });
    return jsonOk({ staff: await listTenantStaff(ctx.tenant!.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'TENANT', permission: 'staff:manage' });
    const body = createSchema.parse(await req.json());
    const created = await createTenantStaff(ctx.tenant!.id, actorFromAuth(ctx), {
      ...body,
      role: body.role as UserRole,
    });
    return jsonOk({ staff: created }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
