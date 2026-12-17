import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createTestDb,
  type DbClientHandle,
  withSystemContext,
  withTenantContext,
} from '@/db';
import { seedDatabase } from '@/db/seed-data';
import { members } from '@/db/schema/membership';
import {
  bills,
  creditExceptions,
  docketLines,
  dockets,
  eodReconciliations,
  outstandingBalances,
  products,
} from '@/db/schema/hospitality';
import { users } from '@/db/schema';
import {
  commitEodReconciliation,
  confirmAndIssueOrder,
  createBarOrder,
  generateDocketBill,
  getEodSummary,
  recordDocketPayment,
  requestAndProcessDeferment,
  requestBillClosure,
  updateProduct,
} from '@/modules/hospitality/service';
import { verifyOfflinePayment } from '@/modules/payments/service';

describe('Hospitality Bar Operations, Price Snapshots, Deferment & EOD Reconciliation', () => {
  let handle: DbClientHandle;
  let igcId: string;
  let waiterActor: { userId: string; name: string; role: string };
  let barmanActor: { userId: string; name: string; role: string };
  let financeActor: { userId: string; name: string; role: string };
  let barAdminActor: { userId: string; name: string; role: string };

  beforeAll(async () => {
    handle = await createTestDb();
    const res = await seedDatabase(handle);
    igcId = res.igcId!;
    const allUsers = await withSystemContext((tx) => tx.select().from(users), handle);
    const findActor = (email: string) => {
      const u = allUsers.find((x) => x.email === email)!;
      return { userId: u.id, name: u.fullName, role: u.role };
    };
    waiterActor = findActor('waiter@ikejagolf.ng');
    barmanActor = findActor('barman@ikejagolf.ng');
    financeActor = findActor('finance@ikejagolf.ng');
    barAdminActor = findActor('baradmin@ikejagolf.ng');
  });

  afterAll(async () => {
    await handle.close();
  });

  it('runs the full waiter -> barman -> bill -> partial verify -> credit exception deferment -> final settle -> EOD flow', async () => {
    const [m9] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'IGC-00109')),
      handle
    );
    const [glenfiddich] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(products).where(eq(products.sku, 'DRK-GLEN')),
      handle
    );
    const [star] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(products).where(eq(products.sku, 'DRK-STAR')),
      handle
    );
    const [unavailableZobo] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(products).where(eq(products.sku, 'DRK-ZOBO')),
      handle
    );

    // 1. Unavailable product rejected (HOS-021)
    await expect(
      createBarOrder(
        igcId,
        waiterActor,
        {
          memberUuid: m9.id,
          items: [{ productId: unavailableZobo.id, quantity: 1 }],
        },
        handle
      )
    ).rejects.toThrow(/unavailable/i);

    // 2. Sponsored guest order attributed to sponsor Member ID (HOS-003)
    const ordRes = await createBarOrder(
      igcId,
      waiterActor,
      {
        memberUuid: m9.id,
        isGuestOrder: true,
        guestName: 'Chief Aliko Guest',
        items: [{ productId: star.id, quantity: 4 }],
        idempotencyKey: 'hosp-test-order-1',
      },
      handle
    );
    expect(ordRes.order.isGuestOrder).toBe(true);
    expect(ordRes.order.memberUuid).toBe(m9.id);

    // 3. Barman confirms partial issue (3 out of 4) -> creates OPEN docket
    const issuedRes = await confirmAndIssueOrder(
      igcId,
      barmanActor,
      ordRes.order.id,
      { issuedLines: [{ lineId: ordRes.lines[0].id, qtyIssued: 3 }] },
      handle
    );
    const docket = issuedRes.docket;
    expect(docket.status).toBe('OPEN');
    expect(docket.runningTotalMinor).toBe(3 * star.unitPriceMinor); // 3 * 150,000 = 450,000 (₦4,500)

    // 4. Update drink price in catalogue -> historical docket line price snapshot must remain unchanged!
    await updateProduct(
      igcId,
      barAdminActor,
      star.id,
      { unitPriceMinor: 250_000, reason: 'Price increase' },
      handle
    );
    const [lineAfterPriceChange] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(docketLines).where(eq(docketLines.docketId, docket.id)),
      handle
    );
    expect(lineAfterPriceChange.unitPriceSnapshotMinor).toBe(150_000);

    // 5. Request bill closure -> barman generates itemised bill -> AWAITING_PAYMENT
    const closureReq = await requestBillClosure(igcId, waiterActor, docket.id, null, handle);
    expect(closureReq.status).toBe('BILL_CLOSURE_REQUESTED');

    const billed = await generateDocketBill(igcId, barmanActor, docket.id, handle);
    expect(billed.docket.status).toBe('AWAITING_PAYMENT');
    expect(billed.bill.totalMinor).toBe(450_000);

    // 6. Attempt to add order directly onto AWAITING_PAYMENT docket must fail (HOS-011)
    const ord2 = await createBarOrder(
      igcId,
      waiterActor,
      { memberUuid: m9.id, items: [{ productId: glenfiddich.id, quantity: 3 }] },
      handle
    );
    await expect(
      confirmAndIssueOrder(
        igcId,
        barmanActor,
        ord2.order.id,
        {
          issuedLines: [{ lineId: ord2.lines[0].id, qtyIssued: 3 }],
          targetDocketId: docket.id,
        },
        handle
      )
    ).rejects.toThrow(/AWAITING_PAYMENT/i);

    // 7. Waiter records partial payment (₦2,000) -> PAYMENT_VERIFICATION (NOT Settled!)
    const payRec = await recordDocketPayment(
      igcId,
      waiterActor,
      docket.id,
      { amountMinor: 200_000, method: 'CASH' },
      handle
    );
    expect(payRec.payment.status).toBe('PENDING');
    expect(payRec.docket?.status).toBe('PAYMENT_VERIFICATION');

    // Dual-control prevents waiter from verifying their own payment
    await expect(
      verifyOfflinePayment(igcId, waiterActor, payRec.payment.id, 'Self verify', handle)
    ).rejects.toThrow(/separate finance/i);

    // Finance Officer verifies partial payment -> PARTIALLY_PAID (remaining ₦2,500)
    await verifyOfflinePayment(igcId, financeActor, payRec.payment.id, 'Cash verified', handle);
    const [partialDocket] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(dockets).where(eq(dockets.id, docket.id)),
      handle
    );
    expect(partialDocket.status).toBe('PARTIALLY_PAID');

    // 8. Defer remaining ₦2,500 (within credit limit) -> docket closes as PENDING_PAYMENT, outstanding_balance created
    const deferRes = await requestAndProcessDeferment(
      igcId,
      barAdminActor,
      docket.id,
      { deferralReason: 'Will settle alongside corporate tab', hasCreditExceptionAuthority: true },
      handle
    );
    expect(deferRes.docket.status).toBe('PENDING_PAYMENT');
    expect(deferRes.outstandingBalance.remainingAmountMinor).toBe(250_000);

    // 9. Issue the 3x Glenfiddich (3 * ₦95,000 = ₦285,000 > Corporate ₦250,000 limit!) -> generate bill -> test credit threshold exception!
    const issuedOrd2 = await confirmAndIssueOrder(
      igcId,
      barmanActor,
      ord2.order.id,
      { issuedLines: [{ lineId: ord2.lines[0].id, qtyIssued: 3 }] },
      handle
    );
    const docket2 = issuedOrd2.docket;
    await generateDocketBill(igcId, barmanActor, docket2.id, handle);

    // Without credit exception authority -> blocked with 422 CREDIT_THRESHOLD_EXCEEDED
    await expect(
      requestAndProcessDeferment(
        igcId,
        waiterActor,
        docket2.id,
        { deferralReason: 'Ask to defer', hasCreditExceptionAuthority: false },
        handle
      )
    ).rejects.toThrow(/exceeds member threshold/i);

    // With Bar Admin credit exception authority + reason -> succeeds and logs credit_exceptions
    const excDefer = await requestAndProcessDeferment(
      igcId,
      barAdminActor,
      docket2.id,
      {
        deferralReason: 'Corporate hospitality event',
        hasCreditExceptionAuthority: true,
        exceptionReason: 'GM pre-approved tournament corporate credit limit uplift',
      },
      handle
    );
    expect(excDefer.exceededThreshold).toBe(true);
    const exceptions = await withTenantContext(
      igcId,
      (tx) => tx.select().from(creditExceptions).where(eq(creditExceptions.memberUuid, m9.id)),
      handle
    );
    expect(exceptions).toHaveLength(1);

    // 10. Pay remaining ₦2,500 on first docket -> finance verifies -> SETTLED!
    const finalPay = await recordDocketPayment(
      igcId,
      waiterActor,
      docket.id,
      { amountMinor: 250_000, method: 'BANK_TRANSFER' },
      handle
    );
    await verifyOfflinePayment(igcId, financeActor, finalPay.payment.id, 'Final balance settled', handle);
    const [settledDocket] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(dockets).where(eq(dockets.id, docket.id)),
      handle
    );
    expect(settledDocket.status).toBe('SETTLED');

    const [settledBill] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(bills).where(eq(bills.docketId, docket.id)),
      handle
    );
    expect(settledBill.financialStatus).toBe('SETTLED');
    expect(settledBill.remainingMinor).toBe(0);

    const [settledBalance] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(outstandingBalances).where(eq(outstandingBalances.docketId, docket.id)),
      handle
    );
    expect(settledBalance.status).toBe('SETTLED');

    // 11. End-of-Day reconciliation preserves deferred & unresolved items cleanly
    const eodPre = await getEodSummary(igcId, handle);
    const eodRecord = await commitEodReconciliation(
      igcId,
      barAdminActor,
      {
        operatingDate: eodPre.operatingDate,
        dispositions: eodPre.unresolvedDockets.map((d) => ({
          docketId: d.id,
          docketRef: d.docketRef,
          status: d.status,
          disposition: 'SUPERVISOR_REVIEW',
          note: 'EOD checked',
        })),
        notes: 'Closing shift balanced',
      },
      handle
    );
    expect(eodRecord.deferredBalancesTotalMinor).toBeGreaterThan(0);
    const eodList = await withTenantContext(
      igcId,
      (tx) => tx.select().from(eodReconciliations),
      handle
    );
    expect(eodList).toHaveLength(1);
  });
});
