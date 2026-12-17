import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { getPlatformDashboard } from '@/modules/platform/service';

export async function GET() {
  try {
    await requireAuth({ scope: 'PLATFORM', permission: 'platform:ops' });
    return jsonOk(await getPlatformDashboard());
  } catch (err) {
    return jsonError(err);
  }
}
