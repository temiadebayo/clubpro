import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import {
  createProduct,
  createProductCategory,
  listCatalogue,
  updateProduct,
} from '@/modules/hospitality/service';

const createProductSchema = z.object({
  kind: z.literal('product').optional(),
  categoryId: z.string().uuid(),
  sku: z.string().min(2).max(48),
  name: z.string().min(2).max(140),
  description: z.string().optional(),
  unitPriceMinor: z.number().int().nonnegative(),
  isAvailable: z.boolean().optional(),
});

const createCategorySchema = z.object({
  kind: z.literal('category'),
  name: z.string().min(2).max(100),
  categoryKind: z.string().optional(),
  sortOrder: z.number().int().optional(),
});

const patchProductSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(2).optional(),
  description: z.string().nullable().optional(),
  unitPriceMinor: z.number().int().nonnegative().optional(),
  isAvailable: z.boolean().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      allowReadOnlyTenant: true,
    });
    return jsonOk(await listCatalogue(ctx.tenant!.id));
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:catalogue',
    });
    const raw = await req.json();
    if (raw && raw.kind === 'category') {
      const body = createCategorySchema.parse(raw);
      const category = await createProductCategory(ctx.tenant!.id, actorFromAuth(ctx), {
        name: body.name,
        kind: body.categoryKind,
        sortOrder: body.sortOrder,
      });
      return jsonOk({ category }, 201);
    }
    const body = createProductSchema.parse(raw);
    const product = await createProduct(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ product }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:catalogue',
    });
    const body = patchProductSchema.parse(await req.json());
    const product = await updateProduct(ctx.tenant!.id, actorFromAuth(ctx), body.id, body);
    return jsonOk({ product });
  } catch (err) {
    return jsonError(err);
  }
}
