import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { listTenantNotifications, retryNotification } from '@/modules/notifications/service';

const retrySchema = z.object({ notificationId: z.string().uuid() });

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'notifications',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const rows = await listTenantNotifications(ctx.tenant!.id, {
      channel: url.searchParams.get('channel') || undefined,
      memberUuid: url.searchParams.get('memberUuid') || undefined,
    });
    return jsonOk({ notifications: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'notifications',
      permission: 'notifications:manage',
    });
    const body = retrySchema.parse(await req.json());
    const notification = await retryNotification(ctx.tenant!.id, body.notificationId);
    return jsonOk({ notification });
  } catch (err) {
    return jsonError(err);
  }
}
