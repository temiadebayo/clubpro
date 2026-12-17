'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  ChevronRight,
  CreditCard,
  FileText,
  Receipt,
  User,
  Wine,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BrandLogo } from '@/components/BrandLogo';
import { ReceiptModal } from '@/components/ReceiptModal';
import {
  AlertBanner,
  Card,
  EmptyState,
  StateDimensionStrip,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

export default function PortalHomePage() {
  const [data, setData] = useState<any | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [busyTabId, setBusyTabId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/portal/dashboard');
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleRequestBill(docketId: string) {
    setBusyTabId(docketId);
    try {
      await apiFetch(`/api/portal/tabs/${docketId}/request-closure`, { method: 'POST' });
      setNotice({ type: 'success', text: 'Bill closure requested.' });
      await loadDashboard();
    } catch (e) {
      setNotice({ type: 'error', text: (e as Error).message });
    } finally {
      setBusyTabId(null);
    }
  }

  return (
    <AppShell
      title="Membership"
      headerAction={
        <Link
          href="/portal/subscription"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
        >
          <CreditCard className="h-3.5 w-3.5" /> Renew
        </Link>
      }
    >
      {(auth) => {
        const currency = auth.tenant?.currency || 'NGN';
        const sub = data?.currentSubscription;
        const nowMs = Date.now();
        const startMs = sub ? new Date(sub.startDate).getTime() : 0;
        const expiryMs = sub ? new Date(sub.expiryDate).getTime() : 0;
        const daysRemaining = sub ? Math.ceil((expiryMs - nowMs) / 86_400_000) : 0;
        const totalCycleMs = sub ? Math.max(86_400_000, expiryMs - startMs) : 365 * 86_400_000;
        const remainingCycleMs = sub ? Math.max(0, Math.min(totalCycleMs, expiryMs - nowMs)) : 0;
        const validityPct = sub ? Number(((remainingCycleMs / totalCycleMs) * 100).toFixed(1)) : 0;

        const outstandingBalances = (data?.outstandingBalances ?? []).filter(
          (b: any) => b.status !== 'SETTLED'
        );
        const outstandingMinor = outstandingBalances.reduce(
          (s: number, b: any) => s + Number(b.remainingAmountMinor || 0),
          0
        );

        const unreadNotifs = (data?.notifications ?? []).filter(
          (n: any) => n.channel === 'IN_APP' && !n.readAt
        ).length;

        const dockets = data?.dockets ?? [];
        const activeDocket =
          dockets.find((d: any) => d.status === 'OPEN' || d.status === 'BILL_CLOSURE_REQUESTED') ??
          dockets.find(
            (d: any) => d.status === 'AWAITING_PAYMENT' || d.status === 'PARTIALLY_PAID'
          ) ??
          null;

        const payments = data?.payments ?? [];
        const receipts = data?.receipts ?? [];
        const receiptByPayment = new Map<string, any>(
          receipts.map((r: any) => [r.paymentId, r])
        );

        const verifiedPayments = payments.filter((p: any) => p.status === 'VERIFIED');
        const subPayments = verifiedPayments.filter((p: any) => p.obligationType === 'SUBSCRIPTION');
        const hospPayments = verifiedPayments.filter(
          (p: any) => p.obligationType !== 'SUBSCRIPTION'
        );
        const subVerifiedMinor = subPayments.reduce(
          (s: number, p: any) => s + Number(p.amountMinor || 0),
          0
        );
        const hospVerifiedMinor = hospPayments.reduce(
          (s: number, p: any) => s + Number(p.amountMinor || 0),
          0
        );
        const totalVerifiedMinor = subVerifiedMinor + hospVerifiedMinor;
        const subSharePct =
          totalVerifiedMinor > 0 ? (subVerifiedMinor / totalVerifiedMinor) * 100 : 0;
        const hospSharePct =
          totalVerifiedMinor > 0 ? Math.max(0, 100 - subSharePct) : 0;
        const pendingPaymentsMinor = payments
          .filter((p: any) => p.status === 'PENDING' || p.status === 'INITIATED')
          .reduce((s: number, p: any) => s + Number(p.amountMinor || 0), 0);

        const currentPlanName =
          data?.subscriptions?.find((s: any) => s.isCurrent)?.planName ||
          data?.category?.name ||
          'Membership';

        return (
          <div className="space-y-5 animate-fade-in">
            {error && <AlertBanner type="error" message={error} />}
            {notice && (
              <AlertBanner
                type={notice.type}
                message={notice.text}
                onDismiss={() => setNotice(null)}
              />
            )}

            {data && (
              <>
                {/* Action Banner (compact 1-line priority actions) */}
                {(sub?.status === 'EXPIRED' ||
                  sub?.status === 'EXPIRING_SOON' ||
                  outstandingMinor > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                    <div className="flex flex-wrap items-center gap-3">
                      {(sub?.status === 'EXPIRED' || sub?.status === 'EXPIRING_SOON') && (
                        <Link
                          href="/portal/subscription"
                          className="inline-flex items-center gap-1.5 font-medium text-neutral-950 hover:underline dark:text-white"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-neutral-950 dark:bg-white" />
                          {sub.status === 'EXPIRED'
                            ? `Expired ${formatDateShort(sub.expiryDate)} · Renew now`
                            : `Expires in ${daysRemaining}d · Renew`}
                          <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                        </Link>
                      )}
                      {outstandingMinor > 0 && (
                        <Link
                          href="/portal/tabs"
                          className="inline-flex items-center gap-1.5 font-medium text-neutral-700 hover:text-neutral-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
                        >
                          <span>
                            Deferred balance: {formatNaira(outstandingMinor, currency)}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                {/* Top Grid: Digital Pass + Quick Actions & Posture */}
                <div className="grid gap-4 lg:grid-cols-12">
                  {/* Hero Digital Membership Card (First on mobile) */}
                  <div className="lg:col-span-5">
                    <div className="flex h-full flex-col justify-between rounded-2xl border border-neutral-800 bg-neutral-950 p-5 sm:p-6 text-white shadow-card dark:border-neutral-800 dark:bg-[#141414]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <BrandLogo size="sm" surface="dark" />
                          <div>
                            <p className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">
                              {data.tenant?.shortCode || 'CLUB'}
                            </p>
                            <p className="text-sm font-semibold text-white">
                              {data.tenant?.displayName}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                          {data.member.standing.charAt(0) +
                            data.member.standing.slice(1).toLowerCase()}
                        </span>
                      </div>

                      <div className="my-5 space-y-2">
                        <h2 className="text-xl font-semibold tracking-tight text-white">
                          {data.member.fullName}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-white">
                            {data.member.memberId}
                          </span>
                          <span className="text-xs text-neutral-400">
                            {data.category?.name || 'Member'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5 border-t border-white/10 pt-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate text-neutral-300">{currentPlanName}</span>
                          <span className="shrink-0 font-mono tabular-nums text-white">
                            {sub
                              ? daysRemaining >= 0
                                ? `${daysRemaining}d left (${Math.round(validityPct)}%)`
                                : `${Math.abs(daysRemaining)}d overdue`
                              : 'Inactive'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                          <div
                            className="h-full rounded-full bg-white transition-all"
                            style={{ width: `${validityPct}%` }}
                          />
                        </div>
                        {sub && (
                          <div className="flex justify-between text-[11px] text-neutral-400">
                            <span>{formatDateShort(sub.startDate)}</span>
                            <span>{formatDateShort(sub.expiryDate)}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-neutral-400">
                        <span>
                          Gate:{' '}
                          <strong className="font-medium text-white">
                            {(data.accessState?.effectiveEligibility || 'RESTRICTED')
                              .replace(/_/g, ' ')
                              .toLowerCase()}
                          </strong>
                          {data.accessState?.syncState ? ` · ${data.accessState.syncState.toLowerCase().replace(/_/g, ' ')}` : ''}
                        </span>
                        <span>Joined {formatDateShort(data.member.dateJoined)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Thumb-Friendly Quick Actions + Authoritative Status */}
                  <div className="flex flex-col gap-4 lg:col-span-7">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Link
                        href="/portal/subscription"
                        className="group flex min-h-[82px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-card transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-[#141414] dark:hover:border-neutral-600"
                      >
                        <div className="flex items-center justify-between">
                          <CreditCard className="h-4 w-4 text-neutral-500" />
                          <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400 transition group-hover:text-neutral-950 dark:group-hover:text-white" />
                        </div>
                        <div>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Renew</p>
                          <p className="mt-0.5 text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {sub
                              ? daysRemaining >= 0
                                ? `${daysRemaining}d left`
                                : 'Overdue'
                              : 'Select plan'}
                          </p>
                        </div>
                      </Link>

                      <Link
                        href="/portal/payments"
                        className="group flex min-h-[82px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-card transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-[#141414] dark:hover:border-neutral-600"
                      >
                        <div className="flex items-center justify-between">
                          <Receipt className="h-4 w-4 text-neutral-500" />
                          <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400 transition group-hover:text-neutral-950 dark:group-hover:text-white" />
                        </div>
                        <div>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            Receipts
                          </p>
                          <p className="mt-0.5 text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {receipts.length} issued
                          </p>
                        </div>
                      </Link>

                      {data.hospitalityEnabled ? (
                        <Link
                          href="/portal/tabs"
                          className="group flex min-h-[82px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-card transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-[#141414] dark:hover:border-neutral-600"
                        >
                          <div className="flex items-center justify-between">
                            <Wine className="h-4 w-4 text-neutral-500" />
                            <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400 transition group-hover:text-neutral-950 dark:group-hover:text-white" />
                          </div>
                          <div>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              Bar tabs
                            </p>
                            <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {activeDocket
                                ? formatNaira(activeDocket.runningTotalMinor, currency)
                                : 'No open tab'}
                            </p>
                          </div>
                        </Link>
                      ) : (
                        <Link
                          href="/portal/profile"
                          className="group flex min-h-[82px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-card transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-[#141414] dark:hover:border-neutral-600"
                        >
                          <div className="flex items-center justify-between">
                            <User className="h-4 w-4 text-neutral-500" />
                            <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400 transition group-hover:text-neutral-950 dark:group-hover:text-white" />
                          </div>
                          <div>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              Profile
                            </p>
                            <p className="mt-0.5 text-xs font-semibold text-neutral-950 dark:text-white">
                              Contact details
                            </p>
                          </div>
                        </Link>
                      )}

                      <Link
                        href="/portal/notifications"
                        className="group flex min-h-[82px] flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-card transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-[#141414] dark:hover:border-neutral-600"
                      >
                        <div className="flex items-center justify-between">
                          <div className="relative">
                            <Bell className="h-4 w-4 text-neutral-500" />
                            {unreadNotifs > 0 && (
                              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-neutral-950 dark:bg-white" />
                            )}
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 text-neutral-400 transition group-hover:text-neutral-950 dark:group-hover:text-white" />
                        </div>
                        <div>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            Notices
                          </p>
                          <p className="mt-0.5 text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {unreadNotifs > 0 ? `${unreadNotifs} unread` : 'All read'}
                          </p>
                        </div>
                      </Link>
                    </div>

                    <Card
                      className="flex-1"
                      title="Account status"
                      action={
                        <Link
                          href="/portal/profile"
                          className="text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
                        >
                          Edit profile
                        </Link>
                      }
                    >
                      <div className="space-y-4">
                        <StateDimensionStrip
                          standing={data.member.standing}
                          subscriptionStatus={sub?.status}
                          accessEligibility={data.accessState?.effectiveEligibility}
                          accessSyncState={data.accessState?.syncState}
                          outstandingMinor={outstandingMinor}
                        />

                        <div className="grid gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/50 sm:grid-cols-2">
                          <div>
                            <p className="text-[11px] text-neutral-500">Email</p>
                            <p className="mt-0.5 truncate font-medium text-neutral-950 dark:text-white">
                              {data.member.email || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-neutral-500">Phone</p>
                            <p className="mt-0.5 font-mono font-medium text-neutral-950 dark:text-white">
                              {data.member.phone || '—'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </div>

                {/* Live Bar Tab & Accurate Spend Breakdown */}
                <div className="grid gap-4 lg:grid-cols-12">
                  {data.hospitalityEnabled && (
                    <Card
                      className="lg:col-span-6"
                      title="Live bar tab"
                      action={
                        <Link
                          href="/portal/tabs"
                          className="text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
                        >
                          All tabs
                        </Link>
                      }
                    >
                      <div className="space-y-4">
                        {activeDocket ? (
                          <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                                  {activeDocket.docketRef}
                                </p>
                                <p className="text-[11px] text-neutral-500">
                                  {activeDocket.operatingDate}
                                </p>
                              </div>
                              <StatusBadge status={activeDocket.status} />
                            </div>

                            <div className="divide-y divide-neutral-200/70 border-t border-neutral-200/70 pt-1 text-xs dark:divide-neutral-800 dark:border-neutral-800">
                              {(activeDocket.lines ?? []).slice(0, 4).map((l: any) => (
                                <div key={l.id} className="flex items-center justify-between py-2">
                                  <span className="text-neutral-700 dark:text-neutral-300">
                                    <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                                      {l.qtyIssued}×
                                    </span>{' '}
                                    {l.productNameSnapshot}
                                  </span>
                                  <span className="font-mono font-medium tabular-nums text-neutral-950 dark:text-white">
                                    {formatNaira(l.lineTotalMinor, currency)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                              <div>
                                <span className="block text-[11px] text-neutral-500">
                                  Running total
                                </span>
                                <span className="font-mono text-base font-semibold tabular-nums text-neutral-950 dark:text-white">
                                  {formatNaira(activeDocket.runningTotalMinor, currency)}
                                </span>
                              </div>
                              {activeDocket.status === 'OPEN' && (
                                <button
                                  type="button"
                                  disabled={busyTabId === activeDocket.id}
                                  onClick={() => handleRequestBill(activeDocket.id)}
                                  className="h-9 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                                >
                                  {busyTabId === activeDocket.id ? 'Sending...' : 'Request bill'}
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-dashed border-neutral-200 p-4 text-center text-xs text-neutral-500 dark:border-neutral-800">
                            No open bar tab today.
                          </div>
                        )}

                        {outstandingMinor > 0 && (
                          <Link
                            href="/portal/tabs"
                            className="flex items-center justify-between rounded-lg border border-neutral-900 bg-neutral-50 px-4 py-3 text-xs dark:border-neutral-300 dark:bg-neutral-900"
                          >
                            <div>
                              <p className="font-medium text-neutral-950 dark:text-white">
                                Deferred balance ({outstandingBalances.length})
                              </p>
                              <p className="text-[11px] text-neutral-500">
                                {outstandingBalances[0]?.docketRef}
                              </p>
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {formatNaira(outstandingMinor, currency)}
                            </span>
                          </Link>
                        )}
                      </div>
                    </Card>
                  )}

                  <Card
                    className={data.hospitalityEnabled ? 'lg:col-span-6' : 'lg:col-span-12'}
                    title="Spend summary"
                    action={
                      <span className="font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(totalVerifiedMinor, currency)}
                      </span>
                    }
                  >
                    <div className="space-y-4">
                      <div>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          {subVerifiedMinor > 0 && (
                            <div
                              className="bg-neutral-950 dark:bg-white"
                              style={{ width: `${subSharePct}%` }}
                              title={`Subscriptions: ${formatNaira(subVerifiedMinor, currency)}`}
                            />
                          )}
                          {hospVerifiedMinor > 0 && (
                            <div
                              className="bg-neutral-400 dark:bg-neutral-500"
                              style={{ width: `${hospSharePct}%` }}
                              title={`Hospitality: ${formatNaira(hospVerifiedMinor, currency)}`}
                            />
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-neutral-500 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-sm bg-neutral-950 dark:bg-white" />
                            Subscriptions
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-sm bg-neutral-400 dark:bg-neutral-500" />
                            Hospitality
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5 border-t border-neutral-100 pt-3 text-xs dark:border-neutral-800">
                        <div className="flex items-center justify-between">
                          <span className="text-neutral-600 dark:text-neutral-400">
                            Subscriptions ({subPayments.length}) · {Math.round(subSharePct)}%
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {formatNaira(subVerifiedMinor, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-neutral-600 dark:text-neutral-400">
                            Hospitality ({hospPayments.length}) · {Math.round(hospSharePct)}%
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {formatNaira(hospVerifiedMinor, currency)}
                          </span>
                        </div>
                        {(pendingPaymentsMinor > 0 || outstandingMinor > 0) && (
                          <div className="flex items-center justify-between border-t border-neutral-100 pt-2 text-neutral-500 dark:border-neutral-800">
                            <span>Pending &amp; deferred</span>
                            <span className="font-mono tabular-nums">
                              {formatNaira(pendingPaymentsMinor + outstandingMinor, currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                </div>

                {/* Recent Activity: Mobile List + Desktop Table */}
                <Card
                  noPadding
                  title="Recent activity"
                  action={
                    <Link
                      href="/portal/payments"
                      className="text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
                    >
                      View all
                    </Link>
                  }
                >
                  {payments.length === 0 ? (
                    <div className="p-6">
                      <EmptyState icon={<Receipt className="h-5 w-5" />} title="No payments yet" />
                    </div>
                  ) : (
                    <>
                      {/* Mobile-native activity feed */}
                      <div className="divide-y divide-neutral-100 dark:divide-neutral-800 sm:hidden">
                        {payments.slice(0, 6).map((p: any) => {
                          const rec = receiptByPayment.get(p.id);
                          return (
                            <div
                              key={p.id}
                              onClick={() => rec && setReceiptId(rec.id)}
                              className={`flex items-center justify-between gap-3 px-4 py-3.5 text-xs ${
                                rec ? 'cursor-pointer active:bg-neutral-50 dark:active:bg-neutral-900' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-neutral-950 dark:text-white">
                                  {p.obligationType.replace(/_/g, ' ').toLowerCase()}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-neutral-500">
                                  {p.paymentRef} · {formatDateShort(p.createdAt)}
                                </p>
                              </div>
                              <div className="shrink-0 space-y-1 text-right">
                                <p className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                  {formatNaira(p.amountMinor, p.currency)}
                                </p>
                                <div className="flex items-center justify-end gap-1.5">
                                  <StatusBadge status={p.status} />
                                  {rec && <FileText className="h-3.5 w-3.5 text-neutral-400" />}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop table */}
                      <div className="hidden overflow-x-auto sm:block">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                              <th className="px-5 py-3">Reference</th>
                              <th className="px-5 py-3">Type</th>
                              <th className="px-5 py-3">Method</th>
                              <th className="px-5 py-3">Date</th>
                              <th className="px-5 py-3">Status</th>
                              <th className="px-5 py-3 text-right">Amount</th>
                              <th className="px-5 py-3 text-right">Receipt</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                            {payments.slice(0, 6).map((p: any) => {
                              const rec = receiptByPayment.get(p.id);
                              return (
                                <tr
                                  key={p.id}
                                  className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                                >
                                  <td className="px-5 py-3.5 font-mono font-medium text-neutral-950 dark:text-white">
                                    {p.paymentRef}
                                  </td>
                                  <td className="px-5 py-3.5 text-neutral-700 dark:text-neutral-300">
                                    {p.obligationType.replace(/_/g, ' ').toLowerCase()}
                                  </td>
                                  <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                                    {p.method.replace(/_/g, ' ').toLowerCase()}
                                  </td>
                                  <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                                    {formatDateTimeShort(p.createdAt)}
                                  </td>
                                  <td className="px-5 py-3.5">
                                    <StatusBadge status={p.status} />
                                  </td>
                                  <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                    {formatNaira(p.amountMinor, p.currency)}
                                  </td>
                                  <td className="px-5 py-3.5 text-right">
                                    {rec ? (
                                      <button
                                        type="button"
                                        onClick={() => setReceiptId(rec.id)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                                      >
                                        <FileText className="h-3 w-3" /> {rec.receiptRef}
                                      </button>
                                    ) : (
                                      <span className="text-neutral-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </Card>
              </>
            )}

            <ReceiptModal receiptId={receiptId} portalMode onClose={() => setReceiptId(null)} />
          </div>
        );
      }}
    </AppShell>
  );
}
