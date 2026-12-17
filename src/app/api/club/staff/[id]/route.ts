import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { updateTenantStaff } from '@/modules/iam/service';
import type { UserRole } from '@/db/schema/iam';

const schema = z.object({
  fullName: z.string().min(2).optional(),
  phone: z.string().nullable().optional(),
  role: z.string().optional(),
  customPermissions: z
    .object({
      grant: z.array(z.string()),
      revoke: z.array(z.string()),
    })
    .optional(),
  isActive: z.boolean().optional(),
  reason: z.string().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({ scope: 'TENANT', permission: 'staff:manage' });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const staff = await updateTenantStaff(ctx.tenant!.id, actorFromAuth(ctx), id, {
      ...body,
      role: body.role as UserRole | undefined,
    });
    return jsonOk({ staff });
  } catch (err) {
    return jsonError(err);
  }
}
