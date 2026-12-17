import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import {
  assignAccessCredential,
  createAccessOverride,
  listAccessOverview,
  reconcileAccessWithVendor,
  retryAccessSyncEvent,
  revokeAccessOverride,
} from '@/modules/access/service';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('assign_credential'),
    memberUuid: z.string().uuid(),
    credentialUid: z.string().min(2),
    credentialType: z.string().optional(),
  }),
  z.object({
    action: z.literal('create_override'),
    memberUuid: z.string().uuid(),
    overrideEffect: z.enum(['PERMITTED', 'RESTRICTED']),
    reason: z.string().min(3),
    expiresAt: z.string().transform((s) => new Date(s)),
  }),
  z.object({
    action: z.literal('revoke_override'),
    overrideId: z.string().uuid(),
    reason: z.string().min(3),
  }),
  z.object({
    action: z.literal('retry_sync'),
    eventId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('reconcile'),
  }),
]);

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'access_control',
      permission: 'access:read',
      allowReadOnlyTenant: true,
    });
    return jsonOk(await listAccessOverview(ctx.tenant!.id));
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const body = actionSchema.parse(await req.json());
    if (body.action === 'create_override' || body.action === 'revoke_override') {
      const ctx = await requireAuth({
        scope: 'TENANT',
        module: 'access_control',
        permission: 'access:override',
      });
      if (body.action === 'create_override') {
        return jsonOk(await createAccessOverride(ctx.tenant!.id, actorFromAuth(ctx), body), 201);
      }
      return jsonOk(
        await revokeAccessOverride(ctx.tenant!.id, actorFromAuth(ctx), body.overrideId, body.reason)
      );
    }

    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'access_control',
      permission: 'access:sync',
    });
    if (body.action === 'assign_credential') {
      return jsonOk(await assignAccessCredential(ctx.tenant!.id, actorFromAuth(ctx), body), 201);
    }
    if (body.action === 'retry_sync') {
      return jsonOk({
        event: await retryAccessSyncEvent(ctx.tenant!.id, actorFromAuth(ctx), body.eventId),
      });
    }
    return jsonOk(await reconcileAccessWithVendor(ctx.tenant!.id, actorFromAuth(ctx)));
  } catch (err) {
    return jsonError(err);
  }
}
