import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { markNotificationRead } from '@/modules/notifications/service';

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'member_portal',
      permission: 'portal:self',
    });
    if (!ctx.user.memberUuid) {
      throw new AppError('NOT_LINKED', 'No member profile linked to this account', 400);
    }
    const { id } = await context.params;
    const notification = await markNotificationRead(ctx.tenant!.id, id, ctx.user.memberUuid);
    return jsonOk({ notification });
  } catch (err) {
    return jsonError(err);
  }
}
