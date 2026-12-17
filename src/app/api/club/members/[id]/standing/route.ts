import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { changeMemberStanding } from '@/modules/membership/service';

const schema = z.object({
  standing: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE', 'DECEASED', 'RESIGNED']),
  reason: z.string().min(3),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:write',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const result = await changeMemberStanding(
      ctx.tenant!.id,
      actorFromAuth(ctx),
      id,
      body.standing,
      body.reason
    );
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
