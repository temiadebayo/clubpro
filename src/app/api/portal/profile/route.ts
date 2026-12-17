import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { updateSelfServiceProfile } from '@/modules/membership/service';

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'member_portal',
      permission: 'portal:self',
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile linked to this account', 400);
    }
    const body = (await req.json()) as Record<string, unknown>;
    const member = await updateSelfServiceProfile(
      ctx.tenant!.id,
      ctx.user.memberUuid,
      actorFromAuth(ctx),
      body
    );
    return jsonOk({ member });
  } catch (err) {
    return jsonError(err);
  }
}
