import { jsonError, jsonOk } from '@/lib/errors';
import { getAuthContext } from '@/lib/auth-context';
import { getEffectivePermissions } from '@/lib/permissions';

export async function GET() {
  try {
    const ctx = await getAuthContext();
    if (!ctx) {
      return jsonOk({ authenticated: false, user: null, tenant: null });
    }
    const effectivePermissions = Array.from(
      getEffectivePermissions(
        ctx.supportSession
          ? { scope: 'TENANT', role: 'CLUB_ADMIN', customPermissions: { grant: [], revoke: [] } }
          : {
              scope: ctx.user.scope,
              role: ctx.user.role,
              customPermissions: ctx.user.customPermissions,
            }
      )
    );
    return jsonOk({
      authenticated: true,
      ...ctx,
      effectivePermissions,
    });
  } catch (err) {
    return jsonError(err);
  }
}
