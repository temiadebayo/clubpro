import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { listMembers, registerMember } from '@/modules/membership/service';

const createMemberSchema = z.object({
  memberId: z.string().min(2).max(64),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  categoryId: z.string().uuid(),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  standing: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE', 'DECEASED', 'RESIGNED']).optional(),
  address: z.string().optional().nullable(),
  emergencyContact: z.string().optional().nullable(),
  creditThresholdOverrideMinor: z.number().int().nonnegative().optional().nullable(),
  planId: z.string().uuid().optional(),
  credentialUid: z.string().optional(),
  portalPassword: z.string().min(8).optional(),
});

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:read',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const members = await listMembers(ctx.tenant!.id, {
      search: url.searchParams.get('search') || undefined,
      standing: url.searchParams.get('standing') || undefined,
      categoryId: url.searchParams.get('categoryId') || undefined,
    });
    return jsonOk({ members });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:write',
    });
    const body = createMemberSchema.parse(await req.json());
    const member = await registerMember(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ member }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
