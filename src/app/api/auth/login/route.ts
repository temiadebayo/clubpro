import { cookies } from 'next/headers';
import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { SESSION_COOKIE_NAME } from '@/lib/auth-context';
import { loginWithPassword } from '@/modules/iam/service';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().optional(),
  totpCode: z.string().optional(),
});

function getDefaultRouteForRole(role: string): string {
  switch (role) {
    case 'PLATFORM_ADMIN':
    case 'PLATFORM_BILLING':
    case 'PLATFORM_SUPPORT':
      return '/ops';
    case 'WAITER':
      return '/club/waiter';
    case 'BARMAN':
      return '/club/barman';
    case 'FINANCE_OFFICER':
      return '/club/finance';
    case 'ACCESS_ADMIN':
      return '/club/access';
    case 'BAR_ADMIN':
      return '/club/hospitality';
    case 'MEMBERSHIP_ADMIN':
      return '/club/members';
    case 'MEMBER':
      return '/portal';
    default:
      return '/club';
  }
}

export async function POST(req: Request) {
  try {
    const body = loginSchema.parse(await req.json());
    const result = await loginWithPassword({
      ...body,
      userAgent: req.headers.get('user-agent') ?? undefined,
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: result.expiresAt,
      secure: process.env.NODE_ENV === 'production',
    });

    return jsonOk({
      user: result.user,
      tenantSlug: result.tenantSlug,
      redirectTo: getDefaultRouteForRole(result.user.role),
    });
  } catch (err) {
    return jsonError(err);
  }
}
