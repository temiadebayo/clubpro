import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withTenantContext } from '@/db';
import {
  productCategories,
  products,
  dockets,
  orders,
  docketLines,
  bills,
  outstandingBalances,
  creditExceptions,
  eodReconciliations,
  type EodItemDisposition,
} from '@/db/schema/hospitality';
import { members, membershipCategories } from '@/db/schema/membership';
import { payments } from '@/db/schema/payments';
import { tenantConfigs, tenants } from '@/db/schema/platform';
import { AppError } from '@/lib/errors';
import { generateBillRef, generateDocketRef, generateOrderRef, generatePaymentRef } from '@/lib/references';
import { formatMoney } from '@/lib/money';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';
import { dispatchNotification } from '@/modules/notifications/service';

function getOperatingDate(timezone = 'Africa/Lagos', date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export async function listCatalogue(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const categories = await tx
        .select()
        .from(productCategories)
        .where(eq(productCategories.tenantId, tenantId))
        .orderBy(asc(productCategories.sortOrder), asc(productCategories.name));
      const items = await tx
        .select()
        .from(products)
        .where(eq(products.tenantId, tenantId))
        .orderBy(asc(products.name));
      const catMap = new Map(categories.map((c) => [c.id, c]));
      return {
        categories,
        products: items.map((p) => ({
          ...p,
          categoryName: catMap.get(p.categoryId)?.name ?? 'General',
          categoryKind: catMap.get(p.categoryId)?.kind ?? 'DRINK',
        })),
      };
    },
    handleOverride
  );
}

export async function createProductCategory(
  tenantId: string,
  actor: AuditActor,
  input: { name: string; kind?: string; sortOrder?: number },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [cat] = await tx
        .insert(productCategories)
        .values({
          tenantId,
          name: input.name.trim(),
          kind: input.kind ?? 'DRINK',
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();
      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'PRODUCT_CATEGORY_CREATED',
        targetType: 'PRODUCT_CATEGORY',
        targetId: cat.id,
        targetLabel: cat.name,
      });
      return cat;
    },
    handleOverride
  );
}

export async function createProduct(
  tenantId: string,
  actor: AuditActor,
  input: {
    categoryId: string;
    sku: string;
    name: string;
    description?: string;
    unitPriceMinor: number;
    isAvailable?: boolean;
  },
  handleOverride?: DbClientHandle
) {
  const sku = input.sku.trim().toUpperCase();
  if (input.unitPriceMinor < 0) {
    throw new AppError('INVALID_PRICE', 'Unit price must be non-negative', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [dup] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.sku, sku)))
        .limit(1);
      if (dup) throw new AppError('DUPLICATE_SKU', `Product SKU "${sku}" already exists`, 409);

      const [created] = await tx
        .insert(products)
        .values({
          tenantId,
          categoryId: input.categoryId,
          sku,
          name: input.name.trim(),
          description: input.description ?? null,
          unitPriceMinor: input.unitPriceMinor,
          isAvailable: input.isAvailable ?? true,
          isActive: true,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'PRODUCT_CREATED',
        targetType: 'PRODUCT',
        targetId: created.id,
        targetLabel: `${created.sku} — ${created.name} (${formatMoney(created.unitPriceMinor)})`,
      });
      return created;
    },
    handleOverride
  );
}

export async function updateProduct(
  tenantId: string,
  actor: AuditActor,
  productId: string,
  input: {
    name?: string;
    description?: string | null;
    unitPriceMinor?: number;
    isAvailable?: boolean;
    isActive?: boolean;
    reason?: string;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.id, productId)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Product not found', 404);

      // HOS-021: Changing product price does NOT mutate historical docket_lines.unitPriceSnapshotMinor
      const [updated] = await tx
        .update(products)
        .set({
          name: input.name?.trim() ?? existing.name,
          description: input.description !== undefined ? input.description : existing.description,
          unitPriceMinor: input.unitPriceMinor !== undefined ? input.unitPriceMinor : existing.unitPriceMinor,
          isAvailable: input.isAvailable !== undefined ? input.isAvailable : existing.isAvailable,
          isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, existing.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'PRODUCT_UPDATED',
        targetType: 'PRODUCT',
        targetId: updated.id,
        targetLabel: updated.name,
        reason: input.reason ?? null,
        beforeState: { unitPriceMinor: existing.unitPriceMinor, isAvailable: existing.isAvailable },
        afterState: { unitPriceMinor: updated.unitPriceMinor, isAvailable: updated.isAvailable },
      });

      return updated;
    },
    handleOverride
  );
}

export interface CreateOrderItemInput {
  productId: string;
  quantity: number;
}

export async function createBarOrder(
  tenantId: string,
  actor: AuditActor,
  input: {
    memberUuid: string;
    items: CreateOrderItemInput[];
    isGuestOrder?: boolean;
    guestName?: string;
    guestNote?: string;
    notes?: string;
    idempotencyKey?: string;
    allowStandingException?: boolean;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.items.length) {
    throw new AppError('EMPTY_ORDER', 'At least one drink item is required', 400);
  }
  if (input.isGuestOrder && !input.guestName?.trim()) {
    throw new AppError('GUEST_NAME_REQUIRED', 'Guest name or description is required for guest orders', 400);
  }

  return withTenantContext(
    tenantId,
    async (tx) => {
      if (input.idempotencyKey) {
        const [dupOrder] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.tenantId, tenantId), eq(orders.idempotencyKey, input.idempotencyKey)))
          .limit(1);
        if (dupOrder) {
          const lines = await tx.select().from(docketLines).where(eq(docketLines.orderId, dupOrder.id));
          return { order: dupOrder, lines, duplicate: true };
        }
      }

      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberUuid)))
        .limit(1);
      if (!member || !tenant) throw new AppError('NOT_FOUND', 'Member not found', 404);

      if (member.standing !== 'ACTIVE' && !input.allowStandingException) {
        throw new AppError(
          'MEMBER_INELIGIBLE',
          `Member ${member.memberId} standing is ${member.standing}; cannot place a bar order without approved exception.`,
          403
        );
      }

      const productIds = input.items.map((i) => i.productId);
      const catalogueRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, tenantId), inArray(products.id, productIds)));
      const prodMap = new Map(catalogueRows.map((p) => [p.id, p]));

      for (const item of input.items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new AppError('INVALID_QUANTITY', 'Order quantities must be positive integers', 400);
        }
        const prod = prodMap.get(item.productId);
        if (!prod || !prod.isActive || !prod.isAvailable) {
          throw new AppError(
            'PRODUCT_UNAVAILABLE',
            `Selected drink "${prod?.name ?? item.productId}" is currently unavailable`,
            400
          );
        }
      }

      const [order] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: generateOrderRef(tenant.shortCode),
          memberUuid: member.id,
          isGuestOrder: Boolean(input.isGuestOrder),
          guestName: input.guestName?.trim() ?? null,
          guestNote: input.guestNote ?? null,
          waiterUserId: actor.userId,
          status: 'SUBMITTED',
          idempotencyKey: input.idempotencyKey ?? null,
          notes: input.notes ?? null,
        })
        .returning();

      const insertedLines = [];
      for (const item of input.items) {
        const prod = prodMap.get(item.productId)!;
        const [line] = await tx
          .insert(docketLines)
          .values({
            tenantId,
            orderId: order.id,
            productId: prod.id,
            productNameSnapshot: prod.name,
            unitPriceSnapshotMinor: prod.unitPriceMinor,
            qtyOrdered: item.quantity,
            qtyIssued: 0,
            lineTotalMinor: 0,
            status: 'PENDING',
          })
          .returning();
        insertedLines.push(line);
      }

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'ORDER_SUBMITTED',
        targetType: 'ORDER',
        targetId: order.id,
        targetLabel: `${order.orderRef} (${member.memberId}${order.isGuestOrder ? ` / Guest: ${order.guestName}` : ''})`,
        afterState: {
          itemCount: insertedLines.length,
          isGuestOrder: order.isGuestOrder,
        },
      });

      await dispatchNotification(tx, {
        tenantId,
        memberUuid: member.id,
        eventCode: 'BAR_ORDER_SUBMITTED',
        channels: ['IN_APP'],
        title: `New Bar Order ${order.orderRef}`,
        body: `Order submitted for ${member.firstName} ${member.lastName} (${member.memberId})${order.isGuestOrder ? ` — Guest: ${order.guestName}` : ''}.`,
        entityType: 'ORDER',
        entityId: order.id,
      });

      return { order, lines: insertedLines, duplicate: false };
    },
    handleOverride
  );
}

async function recalculateDocketTotal(tx: DbTx, docketId: string) {
  const lines = await tx.select().from(docketLines).where(eq(docketLines.docketId, docketId));
  const runningTotalMinor = lines
    .filter((l) => l.status !== 'CANCELLED')
    .reduce((sum, l) => sum + Number(l.lineTotalMinor), 0);
  const [updated] = await tx
    .update(dockets)
    .set({ runningTotalMinor, updatedAt: new Date() })
    .where(eq(dockets.id, docketId))
    .returning();
  return updated;
}

export async function confirmAndIssueOrder(
  tenantId: string,
  actor: AuditActor,
  orderId: string,
  input: {
    issuedLines: Array<{ lineId: string; qtyIssued: number }>;
    targetDocketId?: string;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
        .limit(1);

      if (!order || !tenant) throw new AppError('NOT_FOUND', 'Order not found', 404);
      if (order.status !== 'SUBMITTED') {
        throw new AppError('INVALID_ORDER_STATE', `Order is already ${order.status}`, 409);
      }

      const lines = await tx
        .select()
        .from(docketLines)
        .where(and(eq(docketLines.tenantId, tenantId), eq(docketLines.orderId, order.id)));
      const issuedMap = new Map(input.issuedLines.map((l) => [l.lineId, l.qtyIssued]));

      // Find or create OPEN docket (HOS-006 / HOS-011)
      let docket: typeof dockets.$inferSelect | undefined;
      if (input.targetDocketId) {
        const [d] = await tx
          .select()
          .from(dockets)
          .where(
            and(
              eq(dockets.tenantId, tenantId),
              eq(dockets.id, input.targetDocketId),
              eq(dockets.memberUuid, order.memberUuid)
            )
          )
          .limit(1);
        if (!d) throw new AppError('NOT_FOUND', 'Target docket not found for member', 404);
        if (d.status !== 'OPEN') {
          throw new AppError(
            'DOCKET_NOT_OPEN',
            `Cannot add items to docket ${d.docketRef} in status ${d.status}. Reopen docket or open a new docket.`,
            409
          );
        }
        docket = d;
      } else {
        const [existingOpen] = await tx
          .select()
          .from(dockets)
          .where(
            and(
              eq(dockets.tenantId, tenantId),
              eq(dockets.memberUuid, order.memberUuid),
              eq(dockets.status, 'OPEN')
            )
          )
          .orderBy(desc(dockets.openedAt))
          .limit(1);

        if (existingOpen && !cfg?.hospitalityPolicy?.allowMultipleOpenDockets) {
          docket = existingOpen;
        } else if (existingOpen && cfg?.hospitalityPolicy?.allowMultipleOpenDockets) {
          docket = existingOpen;
        }
      }

      let createdNewDocket = false;
      if (!docket) {
        const [newDocket] = await tx
          .insert(dockets)
          .values({
            tenantId,
            docketRef: generateDocketRef(tenant.shortCode),
            memberUuid: order.memberUuid,
            status: 'OPEN',
            runningTotalMinor: 0,
            openedByUserId: actor.userId,
            operatingDate: getOperatingDate(tenant.timezone),
          })
          .returning();
        docket = newDocket;
        createdNewDocket = true;
      }

      let anyPartial = false;
      let anyIssued = false;
      for (const line of lines) {
        const qtyIssued = issuedMap.has(line.id) ? issuedMap.get(line.id)! : line.qtyOrdered;
        if (!Number.isInteger(qtyIssued) || qtyIssued < 0 || qtyIssued > line.qtyOrdered) {
          throw new AppError(
            'INVALID_QTY_ISSUED',
            `Issued quantity for "${line.productNameSnapshot}" must be between 0 and ${line.qtyOrdered}`,
            400
          );
        }
        if (qtyIssued < line.qtyOrdered) anyPartial = true;
        if (qtyIssued > 0) anyIssued = true;

        const lineTotalMinor = Number(line.unitPriceSnapshotMinor) * qtyIssued;
        await tx
          .update(docketLines)
          .set({
            docketId: docket.id,
            qtyIssued,
            lineTotalMinor,
            status: qtyIssued === 0 ? 'CANCELLED' : 'ISSUED',
            adjustmentReason: qtyIssued < line.qtyOrdered ? 'Availability confirmed at bar' : null,
            adjustedByUserId: qtyIssued < line.qtyOrdered ? actor.userId : null,
            updatedAt: new Date(),
          })
          .where(eq(docketLines.id, line.id));
      }

      const finalOrderStatus = !anyIssued
        ? 'CANCELLED'
        : anyPartial
        ? 'PARTIALLY_ISSUED'
        : 'ISSUED';

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          docketId: docket.id,
          barmanUserId: actor.userId,
          status: finalOrderStatus,
          issuedAt: new Date(),
        })
        .where(eq(orders.id, order.id))
        .returning();

      const updatedDocket = await recalculateDocketTotal(tx, docket.id);

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'ORDER_ISSUED',
        targetType: 'DOCKET',
        targetId: docket.id,
        targetLabel: `${docket.docketRef} <- ${order.orderRef}`,
        afterState: {
          orderStatus: finalOrderStatus,
          docketRunningTotalMinor: updatedDocket.runningTotalMinor,
          createdNewDocket,
        },
      });

      await dispatchNotification(tx, {
        tenantId,
        memberUuid: order.memberUuid,
        eventCode: createdNewDocket ? 'DOCKET_OPENED' : 'DRINKS_ISSUED',
        channels: ['IN_APP'],
        title: `Drinks Issued (${docket.docketRef})`,
        body: `Order ${order.orderRef} issued to docket ${docket.docketRef}. Running tab: ${formatMoney(updatedDocket.runningTotalMinor, tenant.currency)}.`,
        entityType: 'DOCKET',
        entityId: docket.id,
      });

      return { order: updatedOrder, docket: updatedDocket };
    },
    handleOverride
  );
}

export async function cancelOrder(
  tenantId: string,
  actor: AuditActor,
  orderId: string,
  reason: string,
  handleOverride?: DbClientHandle
) {
  if (!reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required to cancel an order', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
        .limit(1);
      if (!order) throw new AppError('NOT_FOUND', 'Order not found', 404);
      if (order.status !== 'SUBMITTED') {
        throw new AppError('CANNOT_CANCEL', 'Only unissued submitted orders can be cancelled directly', 409);
      }

      const [cancelled] = await tx
        .update(orders)
        .set({ status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.trim() })
        .where(eq(orders.id, order.id))
        .returning();

      await tx
        .update(docketLines)
        .set({ status: 'CANCELLED', adjustmentReason: reason.trim(), adjustedByUserId: actor.userId })
        .where(eq(docketLines.orderId, order.id));

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'ORDER_CANCELLED',
        targetType: 'ORDER',
        targetId: order.id,
        targetLabel: order.orderRef,
        reason,
      });

      return cancelled;
    },
    handleOverride
  );
}

export async function amendDocketLine(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  lineId: string,
  input: { qtyIssued: number; reason: string },
  handleOverride?: DbClientHandle
) {
  if (!input.reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required to amend a docket line', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);
      if (!docket) throw new AppError('NOT_FOUND', 'Docket not found', 404);
      if (docket.status !== 'OPEN' && docket.status !== 'BILL_CLOSURE_REQUESTED') {
        throw new AppError('DOCKET_LOCKED', `Cannot amend lines when docket is ${docket.status}`, 409);
      }

      const [line] = await tx
        .select()
        .from(docketLines)
        .where(and(eq(docketLines.tenantId, tenantId), eq(docketLines.id, lineId), eq(docketLines.docketId, docketId)))
        .limit(1);
      if (!line) throw new AppError('NOT_FOUND', 'Docket line not found', 404);
      if (!Number.isInteger(input.qtyIssued) || input.qtyIssued < 0) {
        throw new AppError('INVALID_QUANTITY', 'Quantity must be a non-negative integer', 400);
      }

      const nextTotal = Number(line.unitPriceSnapshotMinor) * input.qtyIssued;
      const [updatedLine] = await tx
        .update(docketLines)
        .set({
          qtyIssued: input.qtyIssued,
          lineTotalMinor: nextTotal,
          status: input.qtyIssued === 0 ? 'CANCELLED' : 'AMENDED',
          adjustmentReason: input.reason.trim(),
          adjustedByUserId: actor.userId,
          updatedAt: new Date(),
        })
        .where(eq(docketLines.id, line.id))
        .returning();

      const updatedDocket = await recalculateDocketTotal(tx, docket.id);

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'DOCKET_LINE_AMENDED',
        targetType: 'DOCKET',
        targetId: docket.id,
        targetLabel: `${docket.docketRef} — ${line.productNameSnapshot}`,
        reason: input.reason.trim(),
        beforeState: { qtyIssued: line.qtyIssued, lineTotalMinor: line.lineTotalMinor },
        afterState: { qtyIssued: updatedLine.qtyIssued, lineTotalMinor: updatedLine.lineTotalMinor },
      });

      return { line: updatedLine, docket: updatedDocket };
    },
    handleOverride
  );
}

export async function requestBillClosure(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  memberUuidRestriction?: string | null,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);
      if (!docket) throw new AppError('NOT_FOUND', 'Docket not found', 404);
      if (memberUuidRestriction && docket.memberUuid !== memberUuidRestriction) {
        throw new AppError('FORBIDDEN', 'Members can only request closure for their own docket', 403);
      }
      if (docket.status !== 'OPEN') {
        throw new AppError('INVALID_STATE', `Bill closure cannot be requested in status ${docket.status}`, 409);
      }

      const [updated] = await tx
        .update(dockets)
        .set({
          status: 'BILL_CLOSURE_REQUESTED',
          billClosureRequestedAt: new Date(),
          billClosureRequestedByUserId: actor.userId,
          updatedAt: new Date(),
        })
        .where(eq(dockets.id, docket.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'BILL_CLOSURE_REQUESTED',
        targetType: 'DOCKET',
        targetId: docket.id,
        targetLabel: docket.docketRef,
      });

      await dispatchNotification(tx, {
        tenantId,
        memberUuid: docket.memberUuid,
        eventCode: 'BILL_CLOSURE_REQUESTED',
        channels: ['IN_APP'],
        title: `Bill Closure Requested (${docket.docketRef})`,
        body: `Bill closure requested for docket ${docket.docketRef}. Bar staff will review and issue the itemised bill.`,
        entityType: 'DOCKET',
        entityId: docket.id,
      });

      return updated;
    },
    handleOverride
  );
}

export async function generateDocketBill(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);
      if (!docket || !tenant) throw new AppError('NOT_FOUND', 'Docket not found', 404);

      if (docket.status !== 'OPEN' && docket.status !== 'BILL_CLOSURE_REQUESTED') {
        throw new AppError('INVALID_STATE', `Cannot generate bill from status ${docket.status}`, 409);
      }

      const lines = await tx
        .select()
        .from(docketLines)
        .where(and(eq(docketLines.tenantId, tenantId), eq(docketLines.docketId, docket.id)));
      const activeTotalMinor = lines
        .filter((l) => l.status !== 'CANCELLED')
        .reduce((sum, l) => sum + Number(l.lineTotalMinor), 0);

      if (activeTotalMinor <= 0) {
        throw new AppError('EMPTY_BILL', 'Cannot generate a bill with zero issued value', 400);
      }

      const [bill] = await tx
        .insert(bills)
        .values({
          tenantId,
          billRef: generateBillRef(tenant.shortCode),
          docketId: docket.id,
          memberUuid: docket.memberUuid,
          subtotalMinor: activeTotalMinor,
          totalMinor: activeTotalMinor,
          verifiedPaidMinor: 0,
          remainingMinor: activeTotalMinor,
          financialStatus: 'UNPAID',
          generatedByUserId: actor.userId,
        })
        .returning();

      const [updatedDocket] = await tx
        .update(dockets)
        .set({
          status: 'AWAITING_PAYMENT',
          runningTotalMinor: activeTotalMinor,
          updatedAt: new Date(),
        })
        .where(eq(dockets.id, docket.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'BILL_GENERATED',
        targetType: 'BILL',
        targetId: bill.id,
        targetLabel: `${bill.billRef} (${docket.docketRef})`,
        afterState: { totalMinor: bill.totalMinor },
      });

      await dispatchNotification(tx, {
        tenantId,
        memberUuid: docket.memberUuid,
        eventCode: 'BILL_GENERATED',
        channels: ['IN_APP', 'EMAIL'],
        title: `Itemised Bill Ready (${bill.billRef})`,
        body: `Bill ${bill.billRef} for docket ${docket.docketRef} is ready: ${formatMoney(bill.totalMinor, tenant.currency)}.`,
        entityType: 'BILL',
        entityId: bill.id,
      });

      return { bill, docket: updatedDocket };
    },
    handleOverride
  );
}

export async function reopenDocket(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  reason: string,
  handleOverride?: DbClientHandle
) {
  if (!reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required to reopen an awaiting-payment docket', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);
      if (!docket) throw new AppError('NOT_FOUND', 'Docket not found', 404);
      if (docket.status !== 'AWAITING_PAYMENT') {
        throw new AppError('INVALID_STATE', 'Only AWAITING_PAYMENT dockets can be reopened', 409);
      }

      // Cancel existing unpaid bill so a fresh bill will be generated later
      await tx
        .update(bills)
        .set({ financialStatus: 'CANCELLED' })
        .where(and(eq(bills.docketId, docket.id), eq(bills.financialStatus, 'UNPAID')));

      const [updated] = await tx
        .update(dockets)
        .set({ status: 'OPEN', updatedAt: new Date() })
        .where(eq(dockets.id, docket.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'DOCKET_REOPENED',
        targetType: 'DOCKET',
        targetId: docket.id,
        targetLabel: docket.docketRef,
        reason,
      });

      return updated;
    },
    handleOverride
  );
}

export async function recordDocketPayment(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  input: {
    amountMinor: number;
    method: 'CASH' | 'POS_CARD' | 'BANK_TRANSFER';
    providerReference?: string;
    payerName?: string;
    notes?: string;
    idempotencyKey?: string;
  },
  handleOverride?: DbClientHandle
) {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('INVALID_AMOUNT', 'Payment amount must be a positive integer', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      if (input.idempotencyKey) {
        const [dup] = await tx
          .select()
          .from(payments)
          .where(and(eq(payments.tenantId, tenantId), eq(payments.idempotencyKey, input.idempotencyKey)))
          .limit(1);
        if (dup) return { payment: dup, duplicate: true };
      }

      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);
      if (!docket || !tenant) throw new AppError('NOT_FOUND', 'Docket not found', 404);

      if (!['AWAITING_PAYMENT', 'PARTIALLY_PAID', 'PENDING_PAYMENT', 'PAYMENT_VERIFICATION'].includes(docket.status)) {
        throw new AppError('INVALID_STATE', `Generate an itemised bill before recording payment (current: ${docket.status})`, 409);
      }

      const [bill] = await tx
        .select()
        .from(bills)
        .where(and(eq(bills.tenantId, tenantId), eq(bills.docketId, docket.id)))
        .orderBy(desc(bills.generatedAt))
        .limit(1);
      if (!bill || bill.financialStatus === 'CANCELLED') {
        throw new AppError('NO_BILL', 'Active bill not found for docket', 400);
      }

      const [payment] = await tx
        .insert(payments)
        .values({
          tenantId,
          paymentRef: generatePaymentRef(tenant.shortCode),
          memberUuid: docket.memberUuid,
          obligationType: 'HOSPITALITY_BILL',
          obligationId: bill.id,
          amountMinor: input.amountMinor,
          currency: tenant.currency,
          method: input.method,
          provider: 'OFFLINE',
          providerReference: input.providerReference ?? null,
          payerName: input.payerName ?? null,
          status: 'PENDING',
          idempotencyKey: input.idempotencyKey ?? null,
          recordedByUserId: actor.userId,
          notes: input.notes ?? null,
          metadata: { docketId: docket.id, docketRef: docket.docketRef, billRef: bill.billRef },
        })
        .returning();

      // HOS-013: Recording payment moves docket to PAYMENT_VERIFICATION, NEVER Settled!
      const [updatedDocket] = await tx
        .update(dockets)
        .set({ status: 'PAYMENT_VERIFICATION', updatedAt: new Date() })
        .where(eq(dockets.id, docket.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'PAYMENT',
        action: 'HOSPITALITY_PAYMENT_RECORDED',
        targetType: 'PAYMENT',
        targetId: payment.id,
        targetLabel: `${payment.paymentRef} (${docket.docketRef})`,
        afterState: { amountMinor: payment.amountMinor, method: payment.method, status: 'PENDING' },
      });

      return { payment, docket: updatedDocket, duplicate: false };
    },
    handleOverride
  );
}

export async function applyVerifiedHospitalityPayment(
  tx: DbTx,
  tenantId: string,
  paymentRow: typeof payments.$inferSelect,
  _actor: AuditActor
) {
  let bill: typeof bills.$inferSelect | undefined;
  let balanceRow: typeof outstandingBalances.$inferSelect | undefined;

  if (paymentRow.obligationType === 'HOSPITALITY_BILL') {
    const [b] = await tx
      .select()
      .from(bills)
      .where(and(eq(bills.tenantId, tenantId), eq(bills.id, paymentRow.obligationId)))
      .limit(1);
    bill = b;
    if (bill) {
      const [ob] = await tx
        .select()
        .from(outstandingBalances)
        .where(and(eq(outstandingBalances.tenantId, tenantId), eq(outstandingBalances.billId, bill.id)))
        .limit(1);
      balanceRow = ob;
    }
  } else if (paymentRow.obligationType === 'OUTSTANDING_BALANCE') {
    const [ob] = await tx
      .select()
      .from(outstandingBalances)
      .where(and(eq(outstandingBalances.tenantId, tenantId), eq(outstandingBalances.id, paymentRow.obligationId)))
      .limit(1);
    balanceRow = ob;
    if (ob) {
      const [b] = await tx
        .select()
        .from(bills)
        .where(and(eq(bills.tenantId, tenantId), eq(bills.id, ob.billId)))
        .limit(1);
      bill = b;
    }
  }

  if (!bill) throw new AppError('BILL_NOT_FOUND', 'Related hospitality bill not found', 404);

  const now = new Date();
  const newPaid = Math.min(Number(bill.totalMinor), Number(bill.verifiedPaidMinor) + Number(paymentRow.amountMinor));
  const newRemaining = Math.max(0, Number(bill.totalMinor) - newPaid);
  const settled = newRemaining === 0;

  const [updatedBill] = await tx
    .update(bills)
    .set({
      verifiedPaidMinor: newPaid,
      remainingMinor: newRemaining,
      financialStatus: settled ? 'SETTLED' : 'PARTIALLY_PAID',
      settledAt: settled ? now : null,
    })
    .where(eq(bills.id, bill.id))
    .returning();

  if (balanceRow) {
    await tx
      .update(outstandingBalances)
      .set({
        verifiedPaidMinor: newPaid,
        remainingAmountMinor: newRemaining,
        status: settled ? 'SETTLED' : 'PARTIALLY_PAID',
        updatedAt: now,
      })
      .where(eq(outstandingBalances.id, balanceRow.id));
  }

  const [updatedDocket] = await tx
    .update(dockets)
    .set({
      status: settled ? 'SETTLED' : 'PARTIALLY_PAID',
      settledAt: settled ? now : null,
      closedAt: settled ? now : null,
      updatedAt: now,
    })
    .where(eq(dockets.id, bill.docketId))
    .returning();

  await dispatchNotification(tx, {
    tenantId,
    memberUuid: paymentRow.memberUuid,
    eventCode: settled ? 'DOCKET_SETTLED' : 'PARTIAL_PAYMENT_VERIFIED',
    channels: ['IN_APP', 'EMAIL'],
    title: settled
      ? `Tab Settled (${updatedDocket.docketRef})`
      : `Partial Payment Verified (${updatedDocket.docketRef})`,
    body: settled
      ? `Payment ${paymentRow.paymentRef} verified. Bill ${bill.billRef} is now fully settled.`
      : `Payment ${paymentRow.paymentRef} of ${formatMoney(paymentRow.amountMinor)} verified. Remaining balance: ${formatMoney(newRemaining)}.`,
    entityType: 'DOCKET',
    entityId: updatedDocket.id,
    idempotencyPrefix: `hosp_pay:${paymentRow.id}`,
  });

  return { bill: updatedBill, docket: updatedDocket };
}

export async function requestAndProcessDeferment(
  tenantId: string,
  actor: AuditActor,
  docketId: string,
  input: {
    deferralReason: string;
    hasCreditExceptionAuthority: boolean;
    exceptionReason?: string;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.deferralReason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason/comment is required for deferred payment', 400);
  }

  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);
      const [docket] = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.id, docketId)))
        .limit(1);

      if (!docket || !tenant) throw new AppError('NOT_FOUND', 'Docket not found', 404);
      if (!['AWAITING_PAYMENT', 'PARTIALLY_PAID'].includes(docket.status)) {
        throw new AppError(
          'INVALID_STATE',
          `Deferment requires a generated bill (AWAITING_PAYMENT or PARTIALLY_PAID; current: ${docket.status})`,
          409
        );
      }

      const [bill] = await tx
        .select()
        .from(bills)
        .where(and(eq(bills.tenantId, tenantId), eq(bills.docketId, docket.id)))
        .orderBy(desc(bills.generatedAt))
        .limit(1);
      if (!bill || bill.financialStatus === 'CANCELLED' || bill.remainingMinor <= 0) {
        throw new AppError('NO_UNPAID_BILL', 'No unpaid bill balance exists to defer', 400);
      }

      const [member] = await tx
        .select()
        .from(members)
        .where(eq(members.id, docket.memberUuid))
        .limit(1);
      if (!member) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [category] = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.id, member.categoryId))
        .limit(1);

      const thresholdMinor =
        member.creditThresholdOverrideMinor ??
        category?.defaultCreditThresholdMinor ??
        cfg?.hospitalityPolicy?.defaultCreditThresholdMinor ??
        5000000;

      const existingBalances = await tx
        .select()
        .from(outstandingBalances)
        .where(and(eq(outstandingBalances.tenantId, tenantId), eq(outstandingBalances.memberUuid, member.id)));

      const currentExposureMinor = existingBalances
        .filter((b) => b.status !== 'SETTLED')
        .reduce((sum, b) => sum + Number(b.remainingAmountMinor), 0);

      const projectedExposureMinor = currentExposureMinor + Number(bill.remainingMinor);
      const exceedsThreshold = projectedExposureMinor > thresholdMinor;

      if (exceedsThreshold) {
        if (!input.hasCreditExceptionAuthority || !input.exceptionReason?.trim()) {
          throw new AppError(
            'CREDIT_THRESHOLD_EXCEEDED',
            `Projected deferred exposure (${formatMoney(projectedExposureMinor, tenant.currency)}) exceeds member threshold (${formatMoney(thresholdMinor, tenant.currency)}). Authorised credit-threshold exception approval with reason is required.`,
            422,
            {
              currentExposureMinor,
              requestedDeferralMinor: bill.remainingMinor,
              projectedExposureMinor,
              thresholdMinor,
            }
          );
        }

        await tx.insert(creditExceptions).values({
          tenantId,
          memberUuid: member.id,
          billId: bill.id,
          currentExposureMinor,
          requestedDeferralMinor: bill.remainingMinor,
          thresholdMinor,
          reason: input.exceptionReason.trim(),
          approvedByUserId: actor.userId,
        });

        await writeAuditLog(tx, {
          tenantId,
          actor,
          category: 'HOSPITALITY',
          action: 'CREDIT_THRESHOLD_EXCEPTION_APPROVED',
          targetType: 'MEMBER',
          targetId: member.id,
          targetLabel: `${member.memberId} — ${docket.docketRef}`,
          reason: input.exceptionReason.trim(),
          afterState: { currentExposureMinor, requestedDeferralMinor: bill.remainingMinor, thresholdMinor },
        });
      }

      const now = new Date();
      const [balance] = await tx
        .insert(outstandingBalances)
        .values({
          tenantId,
          memberUuid: member.id,
          billId: bill.id,
          docketId: docket.id,
          originalAmountMinor: bill.totalMinor,
          verifiedPaidMinor: bill.verifiedPaidMinor,
          remainingAmountMinor: bill.remainingMinor,
          deferralReason: input.deferralReason.trim(),
          approvedByUserId: actor.userId,
          approvedAt: now,
          status: bill.verifiedPaidMinor > 0 ? 'PARTIALLY_PAID' : 'OPEN',
        })
        .returning();

      await tx
        .update(bills)
        .set({ financialStatus: 'DEFERRED' })
        .where(eq(bills.id, bill.id));

      // HOS-015: Operational docket closes as PENDING_PAYMENT while preserving financial obligation
      const [updatedDocket] = await tx
        .update(dockets)
        .set({
          status: 'PENDING_PAYMENT',
          closedAt: now,
          updatedAt: now,
        })
        .where(eq(dockets.id, docket.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'DOCKET_DEFERRED',
        targetType: 'DOCKET',
        targetId: docket.id,
        targetLabel: `${docket.docketRef} (${member.memberId})`,
        reason: input.deferralReason.trim(),
        afterState: {
          docketStatus: 'PENDING_PAYMENT',
          outstandingAmountMinor: balance.remainingAmountMinor,
          exceededThreshold: exceedsThreshold,
        },
      });

      await dispatchNotification(tx, {
        tenantId,
        memberUuid: member.id,
        eventCode: 'DOCKET_DEFERRED',
        channels: ['IN_APP', 'EMAIL'],
        title: `Deferred Tab Recorded (${docket.docketRef})`,
        body: `Your bar tab ${docket.docketRef} has an approved deferred balance of ${formatMoney(balance.remainingAmountMinor, tenant.currency)}.`,
        entityType: 'OUTSTANDING_BALANCE',
        entityId: balance.id,
      });

      return { docket: updatedDocket, outstandingBalance: balance, exceededThreshold: exceedsThreshold };
    },
    handleOverride
  );
}

export async function listDockets(
  tenantId: string,
  filters?: { status?: string; memberUuid?: string },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allDockets = await tx
        .select()
        .from(dockets)
        .where(eq(dockets.tenantId, tenantId))
        .orderBy(desc(dockets.openedAt));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const allLines = await tx.select().from(docketLines).where(eq(docketLines.tenantId, tenantId));
      const allBills = await tx.select().from(bills).where(eq(bills.tenantId, tenantId));
      const allOrders = await tx.select().from(orders).where(eq(orders.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const linesByDocket = new Map<string, typeof allLines>();
      for (const l of allLines) {
        if (!l.docketId) continue;
        const arr = linesByDocket.get(l.docketId) ?? [];
        arr.push(l);
        linesByDocket.set(l.docketId, arr);
      }
      const billByDocket = new Map<string, (typeof allBills)[number]>();
      for (const b of allBills) {
        if (b.financialStatus !== 'CANCELLED') {
          billByDocket.set(b.docketId, b);
        }
      }
      const ordersByDocket = new Map<string, typeof allOrders>();
      for (const o of allOrders) {
        if (!o.docketId) continue;
        const arr = ordersByDocket.get(o.docketId) ?? [];
        arr.push(o);
        ordersByDocket.set(o.docketId, arr);
      }

      return allDockets
        .filter((d) => {
          if (filters?.status && d.status !== filters.status) return false;
          if (filters?.memberUuid && d.memberUuid !== filters.memberUuid) return false;
          return true;
        })
        .map((d) => {
          const m = memberMap.get(d.memberUuid);
          return {
            ...d,
            memberId: m?.memberId ?? '',
            memberName: m ? `${m.firstName} ${m.lastName}` : '',
            lines: linesByDocket.get(d.id) ?? [],
            bill: billByDocket.get(d.id) ?? null,
            orders: ordersByDocket.get(d.id) ?? [],
          };
        });
    },
    handleOverride
  );
}

export async function listPendingOrders(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allOrders = await tx
        .select()
        .from(orders)
        .where(eq(orders.tenantId, tenantId))
        .orderBy(desc(orders.submittedAt));
      const allLines = await tx.select().from(docketLines).where(eq(docketLines.tenantId, tenantId));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const linesByOrder = new Map<string, typeof allLines>();
      for (const l of allLines) {
        const arr = linesByOrder.get(l.orderId) ?? [];
        arr.push(l);
        linesByOrder.set(l.orderId, arr);
      }

      return allOrders.map((o) => {
        const m = memberMap.get(o.memberUuid);
        return {
          ...o,
          memberId: m?.memberId ?? '',
          memberName: m ? `${m.firstName} ${m.lastName}` : '',
          lines: linesByOrder.get(o.id) ?? [],
        };
      });
    },
    handleOverride
  );
}

export async function listOutstandingBalances(
  tenantId: string,
  memberUuid?: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const rows = await tx
        .select()
        .from(outstandingBalances)
        .where(
          memberUuid
            ? and(eq(outstandingBalances.tenantId, tenantId), eq(outstandingBalances.memberUuid, memberUuid))
            : eq(outstandingBalances.tenantId, tenantId)
        )
        .orderBy(desc(outstandingBalances.createdAt));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
      const allBills = await tx.select().from(bills).where(eq(bills.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const docketMap = new Map(allDockets.map((d) => [d.id, d]));
      const billMap = new Map(allBills.map((b) => [b.id, b]));

      return rows.map((r) => {
        const m = memberMap.get(r.memberUuid);
        return {
          ...r,
          memberId: m?.memberId ?? '',
          memberName: m ? `${m.firstName} ${m.lastName}` : '',
          docketRef: docketMap.get(r.docketId)?.docketRef ?? '',
          billRef: billMap.get(r.billId)?.billRef ?? '',
        };
      });
    },
    handleOverride
  );
}

export async function getHospitalityDashboard(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
      const allLines = await tx.select().from(docketLines).where(eq(docketLines.tenantId, tenantId));
      const allPayments = await tx
        .select()
        .from(payments)
        .where(eq(payments.tenantId, tenantId))
        .orderBy(desc(payments.createdAt));
      const allBalances = await tx
        .select()
        .from(outstandingBalances)
        .where(eq(outstandingBalances.tenantId, tenantId));
      const allOrders = await tx
        .select()
        .from(orders)
        .where(eq(orders.tenantId, tenantId))
        .orderBy(desc(orders.submittedAt));

      const activeDockets = allDockets.filter((d) =>
        ['OPEN', 'BILL_CLOSURE_REQUESTED'].includes(d.status)
      );
      const awaitingPaymentDockets = allDockets.filter((d) =>
        ['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'PARTIALLY_PAID'].includes(d.status)
      );
      const hospitalityPayments = allPayments.filter(
        (p) => p.obligationType === 'HOSPITALITY_BILL' || p.obligationType === 'OUTSTANDING_BALANCE'
      );
      const verifiedCollectionsMinor = hospitalityPayments
        .filter((p) => p.status === 'VERIFIED')
        .reduce((s, p) => s + Number(p.amountMinor), 0);

      const outstandingTotalMinor = allBalances
        .filter((b) => b.status !== 'SETTLED')
        .reduce((s, b) => s + Number(b.remainingAmountMinor), 0);

      const activeValueMinor = activeDockets.reduce((s, d) => s + Number(d.runningTotalMinor), 0);
      const awaitingValueMinor = awaitingPaymentDockets.reduce(
        (s, d) => s + Number(d.runningTotalMinor),
        0
      );

      // Top-selling drinks derived from issued docket lines (HOS-022)
      let totalIssuedUnits = 0;
      let totalIssuedRevenueMinor = 0;
      const salesByProduct = new Map<string, { name: string; qtyIssued: number; revenueMinor: number }>();
      for (const l of allLines) {
        if (l.status === 'CANCELLED' || l.qtyIssued <= 0) continue;
        totalIssuedUnits += l.qtyIssued;
        totalIssuedRevenueMinor += Number(l.lineTotalMinor);
        const cur = salesByProduct.get(l.productNameSnapshot) ?? {
          name: l.productNameSnapshot,
          qtyIssued: 0,
          revenueMinor: 0,
        };
        cur.qtyIssued += l.qtyIssued;
        cur.revenueMinor += Number(l.lineTotalMinor);
        salesByProduct.set(l.productNameSnapshot, cur);
      }
      const topDrinks = Array.from(salesByProduct.values())
        .sort((a, b) => b.qtyIssued - a.qtyIssued)
        .slice(0, 6);

      return {
        metrics: {
          activeDocketsCount: activeDockets.length,
          activeValueMinor,
          awaitingPaymentCount: awaitingPaymentDockets.length,
          awaitingValueMinor,
          verifiedCollectionsMinor,
          outstandingTotalMinor,
          pendingOrdersCount: allOrders.filter((o) => o.status === 'SUBMITTED').length,
          totalIssuedUnits,
          totalIssuedRevenueMinor,
        },
        topDrinks,
        recentOrders: allOrders.slice(0, 8),
        recentPayments: hospitalityPayments.slice(0, 8),
      };
    },
    handleOverride
  );
}

export async function getEodSummary(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);
      const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const allBalances = await tx
        .select()
        .from(outstandingBalances)
        .where(eq(outstandingBalances.tenantId, tenantId));
      const allPayments = await tx.select().from(payments).where(eq(payments.tenantId, tenantId));
      const history = await tx
        .select()
        .from(eodReconciliations)
        .where(eq(eodReconciliations.tenantId, tenantId))
        .orderBy(desc(eodReconciliations.reconciledAt))
        .limit(10);

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const unresolvedDockets = allDockets
        .filter((d) => !['SETTLED', 'CANCELLED', 'PENDING_PAYMENT'].includes(d.status))
        .map((d) => ({
          ...d,
          memberId: memberMap.get(d.memberUuid)?.memberId ?? '',
          memberName: memberMap.get(d.memberUuid)
            ? `${memberMap.get(d.memberUuid)!.firstName} ${memberMap.get(d.memberUuid)!.lastName}`
            : '',
        }));

      const verifiedCollectionsMinor = allPayments
        .filter(
          (p) =>
            p.status === 'VERIFIED' &&
            (p.obligationType === 'HOSPITALITY_BILL' || p.obligationType === 'OUTSTANDING_BALANCE')
        )
        .reduce((s, p) => s + Number(p.amountMinor), 0);

      const deferredBalancesTotalMinor = allBalances
        .filter((b) => b.status !== 'SETTLED')
        .reduce((s, b) => s + Number(b.remainingAmountMinor), 0);

      return {
        operatingDate: getOperatingDate(tenant?.timezone ?? 'Africa/Lagos'),
        policy: cfg?.hospitalityPolicy ?? null,
        unresolvedDockets,
        verifiedCollectionsMinor,
        deferredBalancesTotalMinor,
        history,
      };
    },
    handleOverride
  );
}

export async function commitEodReconciliation(
  tenantId: string,
  actor: AuditActor,
  input: {
    operatingDate?: string;
    dispositions: EodItemDisposition[];
    notes?: string;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);
      const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
      const allBalances = await tx
        .select()
        .from(outstandingBalances)
        .where(eq(outstandingBalances.tenantId, tenantId));
      const allPayments = await tx.select().from(payments).where(eq(payments.tenantId, tenantId));

      const openCount = allDockets.filter((d) =>
        ['OPEN', 'BILL_CLOSURE_REQUESTED'].includes(d.status)
      ).length;
      const awaitingCount = allDockets.filter((d) => d.status === 'AWAITING_PAYMENT').length;
      const pendingVerifCount = allDockets.filter((d) => d.status === 'PAYMENT_VERIFICATION').length;

      const verifiedCollectionsMinor = allPayments
        .filter(
          (p) =>
            p.status === 'VERIFIED' &&
            (p.obligationType === 'HOSPITALITY_BILL' || p.obligationType === 'OUTSTANDING_BALANCE')
        )
        .reduce((s, p) => s + Number(p.amountMinor), 0);
      const deferredBalancesTotalMinor = allBalances
        .filter((b) => b.status !== 'SETTLED')
        .reduce((s, b) => s + Number(b.remainingAmountMinor), 0);

      const operatingDate = input.operatingDate || getOperatingDate(tenant?.timezone ?? 'Africa/Lagos');
      const policyApplied = cfg?.hospitalityPolicy?.eodOpenTabPolicy ?? 'SUPERVISOR_REVIEW';

      // HOS-019: Record EOD state & dispositions without silently discarding or settling balances!
      const [record] = await tx
        .insert(eodReconciliations)
        .values({
          tenantId,
          operatingDate,
          policyApplied,
          operatorUserId: actor.userId,
          openDocketsCount: openCount,
          awaitingPaymentCount: awaitingCount,
          pendingVerificationCount: pendingVerifCount,
          deferredBalancesTotalMinor,
          verifiedCollectionsMinor,
          itemDispositions: input.dispositions,
          notes: input.notes ?? null,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'HOSPITALITY',
        action: 'EOD_RECONCILIATION_COMMITTED',
        targetType: 'EOD_RECONCILIATION',
        targetId: record.id,
        targetLabel: operatingDate,
        afterState: {
          policyApplied,
          openCount,
          awaitingCount,
          pendingVerifCount,
          deferredBalancesTotalMinor,
        },
      });

      return record;
    },
    handleOverride
  );
}
