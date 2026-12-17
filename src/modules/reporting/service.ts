import { desc, eq } from 'drizzle-orm';
import { type DbClientHandle, withTenantContext } from '@/db';
import { members, membershipCategories } from '@/db/schema/membership';
import { memberSubscriptions, subscriptionPlans } from '@/db/schema/subscriptions';
import { payments, receipts } from '@/db/schema/payments';
import { accessEligibilityStates, accessSyncEvents } from '@/db/schema/access';
import { dockets, docketLines, outstandingBalances } from '@/db/schema/hospitality';
import { formatMoney, minorToMajor } from '@/lib/money';
import { exportRowsToCsv, exportRowsToXlsx } from '@/lib/csv-xlsx';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function getClubDashboard(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const allCategories = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));
      const allSubs = await tx
        .select()
        .from(memberSubscriptions)
        .where(eq(memberSubscriptions.tenantId, tenantId));
      const currentSubs = allSubs.filter((s) => s.isCurrent);
      const allPayments = await tx
        .select()
        .from(payments)
        .where(eq(payments.tenantId, tenantId))
        .orderBy(desc(payments.createdAt));
      const allAccess = await tx
        .select()
        .from(accessEligibilityStates)
        .where(eq(accessEligibilityStates.tenantId, tenantId));
      const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
      const allBalances = await tx
        .select()
        .from(outstandingBalances)
        .where(eq(outstandingBalances.tenantId, tenantId));
      const syncEvents = await tx
        .select()
        .from(accessSyncEvents)
        .where(eq(accessSyncEvents.tenantId, tenantId));

      const subStatusCounts: Record<string, number> = {};
      for (const s of currentSubs) {
        subStatusCounts[s.status] = (subStatusCounts[s.status] ?? 0) + 1;
      }
      const unassignedCount = Math.max(0, allMembers.length - currentSubs.length);
      if (unassignedCount > 0) {
        subStatusCounts.NONE = unassignedCount;
      }

      const categoryCounts = new Map<string, number>();
      for (const m of allMembers) {
        categoryCounts.set(m.categoryId, (categoryCounts.get(m.categoryId) ?? 0) + 1);
      }
      const categoryBreakdown = allCategories
        .map((c) => ({
          code: c.code,
          name: c.name,
          count: categoryCounts.get(c.id) ?? 0,
        }))
        .sort((a, b) => b.count - a.count);

      const verifiedPayments = allPayments.filter((p) => p.status === 'VERIFIED');
      const subscriptionCollectionsMinor = verifiedPayments
        .filter((p) => p.obligationType === 'SUBSCRIPTION')
        .reduce((s, p) => s + Number(p.amountMinor), 0);
      const hospitalityCollectionsMinor = verifiedPayments
        .filter((p) => p.obligationType !== 'SUBSCRIPTION')
        .reduce((s, p) => s + Number(p.amountMinor), 0);

      const now = new Date();
      const monthlyCollections: Array<{
        monthKey: string;
        label: string;
        subscriptionMinor: number;
        hospitalityMinor: number;
        totalMinor: number;
        count: number;
      }> = [];
      const monthMap = new Map<string, (typeof monthlyCollections)[number]>();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const bucket = {
          monthKey: key,
          label: MONTH_SHORT[d.getUTCMonth()],
          subscriptionMinor: 0,
          hospitalityMinor: 0,
          totalMinor: 0,
          count: 0,
        };
        monthlyCollections.push(bucket);
        monthMap.set(key, bucket);
      }
      for (const p of verifiedPayments) {
        const dt = new Date(p.verifiedAt ?? p.createdAt);
        const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
        const bucket = monthMap.get(key);
        if (!bucket) continue;
        const amt = Number(p.amountMinor);
        if (p.obligationType === 'SUBSCRIPTION') bucket.subscriptionMinor += amt;
        else bucket.hospitalityMinor += amt;
        bucket.totalMinor += amt;
        bucket.count += 1;
      }

      const pendingPayments = allPayments.filter(
        (p) => p.status === 'PENDING' || p.status === 'INITIATED'
      );
      const outstandingBalanceMinor = allBalances
        .filter((b) => b.status !== 'SETTLED')
        .reduce((s, b) => s + Number(b.remainingAmountMinor), 0);

      const restrictedAccessCount = allAccess.filter((a) =>
        a.effectiveEligibility.includes('RESTRICTED')
      ).length;
      const failedAccessSyncCount = syncEvents.filter((e) => e.status === 'FAILED').length;
      const inGoodStandingSubscriptions =
        (subStatusCounts.ACTIVE ?? 0) +
        (subStatusCounts.EXPIRING_SOON ?? 0) +
        (subStatusCounts.EXEMPTED ?? 0);

      return {
        membership: {
          totalMembers: allMembers.length,
          activeStandingMembers: allMembers.filter((m) => m.standing === 'ACTIVE').length,
          activeSubscriptions: subStatusCounts.ACTIVE ?? 0,
          inGoodStandingSubscriptions,
          expiringSoonCount: subStatusCounts.EXPIRING_SOON ?? 0,
          expiredOrGraceCount: (subStatusCounts.EXPIRED ?? 0) + (subStatusCounts.GRACE_PERIOD ?? 0),
          subStatusCounts,
          categoryBreakdown,
        },
        finance: {
          subscriptionCollectionsMinor,
          hospitalityCollectionsMinor,
          totalCollectionsMinor: subscriptionCollectionsMinor + hospitalityCollectionsMinor,
          pendingVerificationCount: pendingPayments.length,
          pendingVerificationMinor: pendingPayments.reduce((s, p) => s + Number(p.amountMinor), 0),
          outstandingBalanceMinor,
        },
        access: {
          permittedCount: allAccess.length - restrictedAccessCount,
          restrictedCount: restrictedAccessCount,
          failedSyncCount: failedAccessSyncCount,
        },
        hospitality: {
          activeDocketsCount: allDockets.filter((d) =>
            ['OPEN', 'BILL_CLOSURE_REQUESTED'].includes(d.status)
          ).length,
          awaitingPaymentCount: allDockets.filter((d) =>
            ['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'PARTIALLY_PAID'].includes(d.status)
          ).length,
          deferredDocketsCount: allDockets.filter((d) => d.status === 'PENDING_PAYMENT').length,
        },
        monthlyCollections,
        recentPayments: allPayments.slice(0, 8),
      };
    },
    handleOverride
  );
}

export async function generateReportData(
  tenantId: string,
  reportType: 'membership' | 'subscriptions' | 'hospitality' | 'outstanding' | 'reconciliation',
  filters?: { from?: string; to?: string; status?: string },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const cats = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));
      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const catMap = new Map(cats.map((c) => [c.id, c]));

      const fromDate = filters?.from ? new Date(filters.from) : null;
      const toDate = filters?.to ? new Date(`${filters.to}T23:59:59.999Z`) : null;
      const inRange = (d: Date) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);

      if (reportType === 'membership') {
        const subs = await tx
          .select()
          .from(memberSubscriptions)
          .where(eq(memberSubscriptions.tenantId, tenantId));
        const subMap = new Map(subs.filter((s) => s.isCurrent).map((s) => [s.memberUuid, s]));
        const access = await tx
          .select()
          .from(accessEligibilityStates)
          .where(eq(accessEligibilityStates.tenantId, tenantId));
        const accessMap = new Map(access.map((a) => [a.memberUuid, a]));

        const rows = allMembers.map((m) => {
          const sub = subMap.get(m.id);
          const acc = accessMap.get(m.id);
          return {
            memberId: m.memberId,
            fullName: `${m.firstName} ${m.lastName}`,
            category: catMap.get(m.categoryId)?.name ?? '',
            standing: m.standing,
            subscriptionStatus: sub?.status ?? 'NONE',
            expiryDate: sub ? sub.expiryDate.toISOString().slice(0, 10) : '',
            accessEligibility: acc?.effectiveEligibility ?? 'RESTRICTED',
            syncState: acc?.syncState ?? 'NOT_MAPPED',
            email: m.email ?? '',
            phone: m.phone ?? '',
          };
        });
        return { title: 'Membership Status & Access Report', rows, totals: { count: rows.length } };
      }

      if (reportType === 'subscriptions') {
        const subs = await tx
          .select()
          .from(memberSubscriptions)
          .where(eq(memberSubscriptions.tenantId, tenantId));
        const plans = await tx
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.tenantId, tenantId));
        const planMap = new Map(plans.map((p) => [p.id, p]));
        const rows = subs
          .filter((s) => s.isCurrent && (!filters?.status || s.status === filters.status))
          .map((s) => {
            const m = memberMap.get(s.memberUuid);
            const p = planMap.get(s.planId);
            return {
              memberId: m?.memberId ?? '',
              memberName: m ? `${m.firstName} ${m.lastName}` : '',
              plan: p?.name ?? '',
              status: s.status,
              feeSnapshot: formatMoney(s.feeSnapshotMinor),
              feeSnapshotMajor: minorToMajor(s.feeSnapshotMinor),
              startDate: s.startDate.toISOString().slice(0, 10),
              expiryDate: s.expiryDate.toISOString().slice(0, 10),
            };
          });
        return {
          title: 'Subscriptions & Renewal Tracking Report',
          rows,
          totals: {
            count: rows.length,
            totalFeeMinor: subs.filter((s) => s.isCurrent).reduce((acc, s) => acc + Number(s.feeSnapshotMinor), 0),
          },
        };
      }

      if (reportType === 'hospitality') {
        const allDockets = await tx.select().from(dockets).where(eq(dockets.tenantId, tenantId));
        const allLines = await tx.select().from(docketLines).where(eq(docketLines.tenantId, tenantId));
        const rows = allDockets
          .filter((d) => inRange(d.openedAt))
          .map((d) => {
            const m = memberMap.get(d.memberUuid);
            const itemCount = allLines
              .filter((l) => l.docketId === d.id && l.status !== 'CANCELLED')
              .reduce((sum, l) => sum + l.qtyIssued, 0);
            return {
              docketRef: d.docketRef,
              operatingDate: d.operatingDate,
              memberId: m?.memberId ?? '',
              memberName: m ? `${m.firstName} ${m.lastName}` : '',
              status: d.status,
              itemsIssued: itemCount,
              totalAmount: formatMoney(d.runningTotalMinor),
              totalMajor: minorToMajor(d.runningTotalMinor),
            };
          });
        return {
          title: 'Hospitality Sales & Consumption Report',
          rows,
          totals: {
            count: rows.length,
            totalSalesMinor: allDockets
              .filter((d) => inRange(d.openedAt) && d.status !== 'CANCELLED')
              .reduce((acc, d) => acc + Number(d.runningTotalMinor), 0),
          },
        };
      }

      if (reportType === 'outstanding') {
        const balances = await tx
          .select()
          .from(outstandingBalances)
          .where(eq(outstandingBalances.tenantId, tenantId));
        const rows = balances
          .filter((b) => b.status !== 'SETTLED')
          .map((b) => {
            const m = memberMap.get(b.memberUuid);
            return {
              memberId: m?.memberId ?? '',
              memberName: m ? `${m.firstName} ${m.lastName}` : '',
              originalAmount: formatMoney(b.originalAmountMinor),
              verifiedPaid: formatMoney(b.verifiedPaidMinor),
              remainingAmount: formatMoney(b.remainingAmountMinor),
              remainingMajor: minorToMajor(b.remainingAmountMinor),
              status: b.status,
              deferralReason: b.deferralReason,
              approvedAt: b.approvedAt.toISOString().slice(0, 10),
            };
          });
        return {
          title: 'Outstanding Member Hospitality Balances',
          rows,
          totals: {
            count: rows.length,
            totalOutstandingMinor: balances
              .filter((b) => b.status !== 'SETTLED')
              .reduce((acc, b) => acc + Number(b.remainingAmountMinor), 0),
          },
        };
      }

      // reconciliation — strictly tenant club member payments, never Club Pro SaaS billing! (PAY-010)
      const allPayments = await tx
        .select()
        .from(payments)
        .where(eq(payments.tenantId, tenantId))
        .orderBy(desc(payments.createdAt));
      const allReceipts = await tx.select().from(receipts).where(eq(receipts.tenantId, tenantId));
      const receiptByPayment = new Map(allReceipts.map((r) => [r.paymentId, r]));

      const filtered = allPayments.filter(
        (p) => inRange(p.createdAt) && (!filters?.status || p.status === filters.status)
      );

      const byMethod: Record<string, { count: number; verifiedMinor: number; pendingMinor: number }> = {};
      for (const p of filtered) {
        const bucket = byMethod[p.method] ?? { count: 0, verifiedMinor: 0, pendingMinor: 0 };
        bucket.count++;
        if (p.status === 'VERIFIED') bucket.verifiedMinor += Number(p.amountMinor);
        if (p.status === 'PENDING' || p.status === 'INITIATED') bucket.pendingMinor += Number(p.amountMinor);
        byMethod[p.method] = bucket;
      }

      const rows = filtered.map((p) => {
        const m = memberMap.get(p.memberUuid);
        const r = receiptByPayment.get(p.id);
        return {
          paymentRef: p.paymentRef,
          receiptRef: r?.receiptRef ?? '',
          date: p.createdAt.toISOString().slice(0, 10),
          memberId: m?.memberId ?? '',
          memberName: m ? `${m.firstName} ${m.lastName}` : '',
          obligationType: p.obligationType,
          method: p.method,
          provider: p.provider,
          status: p.status,
          amount: formatMoney(p.amountMinor),
          amountMajor: minorToMajor(p.amountMinor),
        };
      });

      return {
        title: 'Club Payment Reconciliation Report',
        rows,
        byMethod,
        totals: {
          count: rows.length,
          verifiedMinor: filtered
            .filter((p) => p.status === 'VERIFIED')
            .reduce((acc, p) => acc + Number(p.amountMinor), 0),
          pendingMinor: filtered
            .filter((p) => p.status === 'PENDING' || p.status === 'INITIATED')
            .reduce((acc, p) => acc + Number(p.amountMinor), 0),
        },
      };
    },
    handleOverride
  );
}

export async function exportReportFile(
  tenantId: string,
  actor: AuditActor,
  reportType: 'membership' | 'subscriptions' | 'hospitality' | 'outstanding' | 'reconciliation',
  format: 'csv' | 'xlsx',
  filters?: { from?: string; to?: string; status?: string },
  handleOverride?: DbClientHandle
) {
  const report = await generateReportData(tenantId, reportType, filters, handleOverride);

  await withTenantContext(
    tenantId,
    async (tx) => {
      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'EXPORT',
        action: 'REPORT_EXPORTED',
        targetType: 'REPORT',
        targetId: reportType,
        targetLabel: `${reportType}.${format}`,
        afterState: { rowCount: report.rows.length, format },
      });
    },
    handleOverride
  );

  if (format === 'csv') {
    return {
      filename: `clubpro-${reportType}-${new Date().toISOString().slice(0, 10)}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      body: Buffer.from(exportRowsToCsv(report.rows), 'utf8'),
    };
  }
  return {
    filename: `clubpro-${reportType}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    body: exportRowsToXlsx(report.rows, reportType),
  };
}
