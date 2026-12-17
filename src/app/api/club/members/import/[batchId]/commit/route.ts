import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { commitMemberImport } from '@/modules/membership/service';

export async function POST(_req: Request, context: { params: Promise<{ batchId: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:import',
    });
    const { batchId } = await context.params;
    const batch = await commitMemberImport(ctx.tenant!.id, actorFromAuth(ctx), batchId);
    return jsonOk({ batch });
  } catch (err) {
    return jsonError(err);
  }
}
