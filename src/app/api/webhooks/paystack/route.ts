import { jsonError, jsonOk } from '@/lib/errors';
import { processWebhookEvent } from '@/modules/payments/service';

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-paystack-signature') || '';
    const result = await processWebhookEvent('PAYSTACK', rawBody, signature);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
