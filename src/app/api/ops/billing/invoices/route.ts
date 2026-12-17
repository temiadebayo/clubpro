import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { createSaasInvoice, listSaasInvoices } from '@/modules/platform/service';

const createInvoiceSchema = z.object({
  tenantId: z.string().uuid(),
  termStart: z.string().transform((s) => new Date(s)),
  termEnd: z.string().transform((s) => new Date(s)),
  dueAt: z.string().transform((s) => new Date(s)),
  lineItems: z
    .array(
      z.object({
        type: z.enum([
          'ANNUAL_LICENCE',
          'ONBOARDING',
          'MIGRATION',
          'INTEGRATION',
          'SUPPORT',
          'MODULE',
        ]),
        description: z.string().min(2),
        amountMinor: z.number().int().positive(),
      })
    )
    .min(1),
});

export async function GET(req: Request) {
  try {
    await requireAuth({ scope: 'PLATFORM', permission: 'platform:billing' });
    const url = new URL(req.url);
    const tenantId = url.searchParams.get('tenantId') || undefined;
    const invoices = await listSaasInvoices(tenantId);
    return jsonOk({ invoices });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:billing' });
    const body = createInvoiceSchema.parse(await req.json());
    const invoice = await createSaasInvoice(actorFromAuth(ctx), body);
    return jsonOk({ invoice }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
