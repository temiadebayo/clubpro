import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';
import { requestAndProcessDeferment } from '@/modules/hospitality/service';

const schema = z.object({
  deferralReason: z.string().min(3),
  exceptionReason: z.string().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:defer_request',
    });
    const { id } = await context.params;
    const body = schema.parse(await req.json());

    const subject = ctx.supportSession
      ? { scope: 'TENANT' as const, role: 'CLUB_ADMIN' as const, customPermissions: { grant: [], revoke: [] } }
      : { scope: ctx.user.scope, role: ctx.user.role, customPermissions: ctx.user.customPermissions };

    const hasCreditExceptionAuthority = hasPermission(subject, 'hospitality:credit_exception');
    const result = await requestAndProcessDeferment(ctx.tenant!.id, actorFromAuth(ctx), id, {
      deferralReason: body.deferralReason,
      hasCreditExceptionAuthority,
      exceptionReason: body.exceptionReason,
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
