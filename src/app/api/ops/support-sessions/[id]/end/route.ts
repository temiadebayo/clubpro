import { cookies } from 'next/headers';
import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth, SESSION_COOKIE_NAME } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';
import { endSupportSession } from '@/modules/platform/service';

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    const { id } = await context.params;

    const isMatchingActiveSupportSession = ctx.supportSession?.id === id;
    const isPlatformSupportOperator =
      ctx.user.scope === 'PLATFORM' &&
      !ctx.supportSession &&
      hasPermission(
        {
          scope: ctx.user.scope,
          role: ctx.user.role,
          customPermissions: ctx.user.customPermissions,
        },
        'platform:support'
      );

    if (!isMatchingActiveSupportSession && !isPlatformSupportOperator) {
      throw new AppError(
        'FORBIDDEN',
        'Only the active support session or an authorised platform support operator may end this session',
        403
      );
    }

    const ended = await endSupportSession(actorFromAuth(ctx), id);
    if (isMatchingActiveSupportSession) {
      const cookieStore = await cookies();
      cookieStore.delete(SESSION_COOKIE_NAME);
    }
    return jsonOk({
      supportSession: ended,
      loggedOutSupportSession: isMatchingActiveSupportSession,
    });
  } catch (err) {
    return jsonError(err);
  }
}
