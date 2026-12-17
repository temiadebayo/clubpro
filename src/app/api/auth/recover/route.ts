import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { requestPasswordRecovery, resetPasswordWithToken } from '@/modules/iam/service';

const recoverSchema = z.object({
  email: z.string().email(),
  tenantSlug: z.string().optional(),
});

const resetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (body && typeof body.token === 'string') {
      const parsed = resetSchema.parse(body);
      const res = await resetPasswordWithToken(parsed.token, parsed.newPassword);
      return jsonOk(res);
    }
    const parsed = recoverSchema.parse(body);
    const res = await requestPasswordRecovery(parsed.email, parsed.tenantSlug);
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
