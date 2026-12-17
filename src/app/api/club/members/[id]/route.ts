import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { getMemberDetail, updateMemberProfile } from '@/modules/membership/service';

const updateSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  categoryId: z.string().uuid().optional(),
  address: z.string().nullable().optional(),
  emergencyContact: z.string().nullable().optional(),
  creditThresholdOverrideMinor: z.number().int().nonnegative().nullable().optional(),
  reason: z.string().optional(),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:read',
      allowReadOnlyTenant: true,
    });
    const { id } = await context.params;
    return jsonOk(await getMemberDetail(ctx.tenant!.id, id));
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:write',
    });
    const { id } = await context.params;
    const body = updateSchema.parse(await req.json());
    const member = await updateMemberProfile(ctx.tenant!.id, actorFromAuth(ctx), id, body);
    return jsonOk({ member });
  } catch (err) {
    return jsonError(err);
  }
}
