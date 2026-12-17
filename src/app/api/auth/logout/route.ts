import { cookies } from 'next/headers';
import { jsonError, jsonOk } from '@/lib/errors';
import { SESSION_COOKIE_NAME } from '@/lib/auth-context';
import { logoutByToken } from '@/modules/iam/service';

export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await logoutByToken(rawToken);
    }
    cookieStore.delete(SESSION_COOKIE_NAME);
    return jsonOk({ loggedOut: true });
  } catch (err) {
    return jsonError(err);
  }
}
