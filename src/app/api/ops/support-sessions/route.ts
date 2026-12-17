import { cookies } from 'next/headers';
import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth, SESSION_COOKIE_NAME } from '@/lib/auth-context';
import { listSupportSessions, startSupportSession } from '@/modules/platform/service';

const schema = z.object({
  tenantId: z.string().uuid(),
  purpose: z.string().min(5),
  ticketRef: z.string().min(2),
  durationMinutes: z.number().int().min(5).max(120).optional(),
});

export async function GET() {
  try {
    await requireAuth({ scope: 'PLATFORM', permission: 'platform:support' });
    const sessions = await listSupportSessions();
    return jsonOk({ supportSessions: sessions });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:support' });
    const body = schema.parse(await req.json());
    const result = await startSupportSession(
      actorFromAuth(ctx),
      body.tenantId,
      body.purpose,
      body.ticketRef,
      body.durationMinutes ?? 30
    );

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, result.sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: result.supportSession.expiresAt,
      secure: process.env.NODE_ENV === 'production',
    });

    return jsonOk({
      supportSession: result.supportSession,
      redirectTo: '/club',
    }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
