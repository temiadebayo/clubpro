import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { setupMfaSecret, verifyAndEnableMfa } from '@/modules/iam/service';

const verifySchema = z.object({ code: z.string().min(6).max(8) });

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth();
    const body = await req.json().catch(() => ({}));
    if (body && typeof body.code === 'string') {
      const parsed = verifySchema.parse(body);
      return jsonOk(await verifyAndEnableMfa(ctx.user.id, parsed.code));
    }
    return jsonOk(await setupMfaSecret(ctx.user.id));
  } catch (err) {
    return jsonError(err);
  }
}
