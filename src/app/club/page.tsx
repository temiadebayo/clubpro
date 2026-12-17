'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CreditCard, Receipt, Users, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  KpiCard,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

type ClubDashboardData = {
  membership: {
    totalMembers: number;
    activeStandingMembers: number;
    activeSubscriptions: number;
    inGoodStandingSubscriptions?: number;
    expiringSoonCount: number;
    expiredOrGraceCount: number;
    subStatusCounts?: Record<string, number>;
    categoryBreakdown?: Array<{ code: string; name: string; count: number }>;
  };
  finance: {
    subscriptionCollectionsMinor: number;
    hospitalityCollectionsMinor: number;
    totalCollectionsMinor: number;
    pendingVerificationCount: number;
    pendingVerificationMinor: number;
    outstandingBalanceMinor: number;
  };
  access: {
    permittedCount: number;
    restrictedCount: number;
    failedSyncCount: number;
  };
  hospitality: {
    activeDocketsCount: number;
    awaitingPaymentCount: number;
    deferredDocketsCount: number;
  };
  monthlyCollections?: Array<{
    monthKey: string;
    label: string;
    subscriptionMinor: number;
    hospitalityMinor: number;
    totalMinor: number;
    count: number;
  }>;
  paymentMethodBreakdown: Record<
    string,
    { count: number; verifiedMinor: number; pendingMinor: number }
  >;
  recentPayments: Array<{
    id: string;
    paymentRef: string;
    obligationType: string;
    amountMinor: number;
    method: string;
    status: string;
    createdAt: string;
  }>;
};

const STANDING_ORDER = [
  'ACTIVE',
  'EXPIRING_SOON',
  'EXEMPTED',
  'GRACE_PERIOD',
  'PENDING_PAYMENT',
  'EXPIRED',
  'SUSPENDED',
  'NONE',
];

const STANDING_SHADES: Record<string, string> = {
  ACTIVE: 'bg-neutral-950 dark:bg-white',
  EXPIRING_SOON: 'bg-neutral-700 dark:bg-neutral-300',
  EXEMPTED: 'bg-neutral-500 dark:bg-neutral-400',
  GRACE_PERIOD: 'bg-neutral-400 dark:bg-neutral-500',
  PENDING_PAYMENT: 'bg-neutral-300 dark:bg-neutral-600',
  EXPIRED: 'bg-neutral-200 dark:bg-neutral-700',
  SUSPENDED: 'bg-neutral-800 dark:bg-neutral-800',
  NONE: 'bg-neutral-100 dark:bg-neutral-900',
};

function formatCompactMoney(minor: number, currency = 'NGN'): string {
  const symbol = currency === 'NGN' ? '₦' : `${currency} `;
  const major = minor / 100;
  if (major >= 1_000_000) return `${symbol}${(major / 1_000_000).toFixed(1)}M`;
  if (major >= 1_000) return `${symbol}${Math.round(major / 1_000)}k`;
  if (major > 0) return `${symbol}${Math.round(major)}`;
  return `${symbol}0`;
}

export default function ClubDashboardPage() {
  const [data, setData] = useState<ClubDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<ClubDashboardData>('/api/club/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <AppShell title="Overview">
      {(auth) => {
        const currency = auth.tenant?.currency || 'NGN';
        const modules = new Set(auth.tenant?.enabledModules ?? []);
        const totalMembers = Math.max(1, data?.membership.totalMembers ?? 1);
        const goodStandingCount =
          data?.membership.inGoodStandingSubscriptions ??
          data?.membership.activeSubscriptions ??
          0;
        const activeSubPct = data
          ? Math.round((goodStandingCount / totalMembers) * 100)
          : 0;

        const methodEntries = Object.entries(data?.paymentMethodBreakdown || {}).sort(
          (a, b) =>
            b[1].verifiedMinor + b[1].pendingMinor - (a[1].verifiedMinor + a[1].pendingMinor)
        );
        const maxMethodMinor = Math.max(
          1,
          ...methodEntries.map(([, v]) => v.verifiedMinor + v.pendingMinor)
        );
        const grandChannelMinor = methodEntries.reduce(
          (s, [, v]) => s + v.verifiedMinor + v.pendingMinor,
          0
        );

        const subCounts = data?.membership.subStatusCounts ?? {};
        const subTotal = Math.max(
          1,
          Object.values(subCounts).reduce((a, b) => a + b, 0)
        );
        const orderedStatuses = [
          ...STANDING_ORDER.filter((k) => (subCounts[k] ?? 0) > 0),
          ...Object.keys(subCounts).filter(
            (k) => !STANDING_ORDER.includes(k) && (subCounts[k] ?? 0) > 0
          ),
        ];

        const months = data?.monthlyCollections ?? [];
        const maxMonthMinor = Math.max(1, ...months.map((m) => m.totalMinor));
        const sixMonthTotalMinor = months.reduce((s, m) => s + m.totalMinor, 0);

        return (
          <div className="space-y-5">
            {error && <AlertBanner type="error" message={error} />}

            {data && (
              <>
                {(data.finance.pendingVerificationCount > 0 ||
                  data.access.failedSyncCount > 0 ||
                  data.hospitality.activeDocketsCount > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {data.finance.pendingVerificationCount > 0 && (
                      <Link
                        href="/club/finance"
                        className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <span>{data.finance.pendingVerificationCount} pending verification</span>
                        <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                      </Link>
                    )}
                    {modules.has('access_control') && data.access.failedSyncCount > 0 && (
                      <Link
                        href="/club/access"
                        className="inline-flex items-center gap-2 rounded-lg border border-neutral-900 bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950"
                      >
                        <span>{data.access.failedSyncCount} failed sync</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {modules.has('hospitality') && data.hospitality.activeDocketsCount > 0 && (
                      <Link
                        href="/club/hospitality"
                        className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <span>{data.hospitality.activeDocketsCount} open tabs</span>
                        <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                      </Link>
                    )}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Members"
                    value={data.membership.totalMembers}
                    hint={`${goodStandingCount}/${data.membership.totalMembers} current (${activeSubPct}%)`}
                    progress={activeSubPct}
                    icon={<Users className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Expiring & overdue"
                    value={data.membership.expiringSoonCount + data.membership.expiredOrGraceCount}
                    hint={`${data.membership.expiringSoonCount} soon · ${data.membership.expiredOrGraceCount} overdue`}
                    icon={<CreditCard className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Collections"
                    value={formatNaira(data.finance.totalCollectionsMinor, currency)}
                    hint={`Subs ${formatNaira(data.finance.subscriptionCollectionsMinor, currency)}`}
                    icon={<Receipt className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Pending & deferred"
                    value={formatNaira(
                      data.finance.outstandingBalanceMinor + data.finance.pendingVerificationMinor,
                      currency
                    )}
                    hint={`${data.finance.pendingVerificationCount} pending · ${formatNaira(data.finance.outstandingBalanceMinor, currency)} deferred`}
                    icon={<Wallet className="h-4 w-4" />}
                  />
                </div>

                {/* 6-Month Verified Collections Column Chart */}
                {months.length > 0 && (
                  <Card
                    title="Collections · 6 months"
                    action={
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm bg-neutral-950 dark:bg-white" />
                          Subscriptions
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm bg-neutral-400 dark:bg-neutral-500" />
                          Hospitality
                        </span>
                        <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                          {formatNaira(sixMonthTotalMinor, currency)}
                        </span>
                      </div>
                    }
                  >
                    <div className="grid grid-cols-6 items-end gap-2 sm:gap-5 pt-2">
                      {months.map((m) => {
                        const subPct = (m.subscriptionMinor / maxMonthMinor) * 100;
                        const hospPct = (m.hospitalityMinor / maxMonthMinor) * 100;
                        const totalHeight =
                          m.totalMinor > 0 ? Math.max(4, subPct + hospPct) : 0;
                        const subShare =
                          m.totalMinor > 0 ? (m.subscriptionMinor / m.totalMinor) * 100 : 0;
                        const hospShare =
                          m.totalMinor > 0 ? Math.max(0, 100 - subShare) : 0;

                        return (
                          <div key={m.monthKey} className="flex flex-col items-center gap-2">
                            <span className="font-mono text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                              {m.totalMinor > 0
                                ? formatCompactMoney(m.totalMinor, currency)
                                : '—'}
                            </span>
                            <div
                              className="flex h-32 w-full max-w-[44px] flex-col justify-end rounded-t-md bg-neutral-50 dark:bg-neutral-900/60"
                              title={`${m.label}: ${formatNaira(m.totalMinor, currency)} (${m.count} payment${m.count === 1 ? '' : 's'})`}
                            >
                              {totalHeight > 0 && (
                                <div
                                  className="flex w-full flex-col overflow-hidden rounded-t-md"
                                  style={{ height: `${totalHeight}%` }}
                                >
                                  {hospShare > 0 && (
                                    <div
                                      className="w-full bg-neutral-400 dark:bg-neutral-500"
                                      style={{ height: `${hospShare}%` }}
                                    />
                                  )}
                                  {subShare > 0 && (
                                    <div
                                      className="w-full bg-neutral-950 dark:bg-white"
                                      style={{ height: `${subShare}%` }}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                            <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                              {m.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}

                <div className="grid gap-5 lg:grid-cols-12">
                  <Card
                    title="Payment channels"
                    className="lg:col-span-6"
                    action={
                      <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm bg-neutral-950 dark:bg-white" />
                          Verified
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm bg-neutral-400 dark:bg-neutral-500" />
                          Pending
                        </span>
                      </div>
                    }
                  >
                    <div className="space-y-4">
                      {methodEntries.map(([method, stats]) => {
                        const channelTotal = stats.verifiedMinor + stats.pendingMinor;
                        const barPct = (channelTotal / maxMethodMinor) * 100;
                        const verifiedInnerPct =
                          channelTotal > 0 ? (stats.verifiedMinor / channelTotal) * 100 : 0;
                        const pendingInnerPct =
                          channelTotal > 0 ? Math.max(0, 100 - verifiedInnerPct) : 0;
                        const sharePct =
                          grandChannelMinor > 0
                            ? Math.round((channelTotal / grandChannelMinor) * 100)
                            : 0;

                        return (
                          <div key={method} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-neutral-800 dark:text-neutral-200">
                                {method.replace(/_/g, ' ').toLowerCase()}{' '}
                                <span className="text-neutral-400">
                                  ({stats.count} · {sharePct}%)
                                </span>
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {formatNaira(channelTotal, currency)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                              <div
                                className="flex h-full overflow-hidden rounded-full"
                                style={{ width: `${barPct}%` }}
                              >
                                {verifiedInnerPct > 0 && (
                                  <div
                                    className="bg-neutral-950 dark:bg-white"
                                    style={{ width: `${verifiedInnerPct}%` }}
                                    title={`Verified: ${formatNaira(stats.verifiedMinor, currency)}`}
                                  />
                                )}
                                {pendingInnerPct > 0 && (
                                  <div
                                    className="bg-neutral-400 dark:bg-neutral-500"
                                    style={{ width: `${pendingInnerPct}%` }}
                                    title={`Pending: ${formatNaira(stats.pendingMinor, currency)}`}
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {methodEntries.length === 0 && (
                        <p className="py-4 text-center text-xs text-neutral-500">No payments yet.</p>
                      )}
                    </div>
                  </Card>

                  <Card
                    title="Subscriptions"
                    className="lg:col-span-6"
                    action={
                      <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {data.membership.totalMembers} total
                      </span>
                    }
                  >
                    <div className="space-y-5">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                        {orderedStatuses.map((key) => {
                          const cnt = subCounts[key] ?? 0;
                          return (
                            <div
                              key={key}
                              className={STANDING_SHADES[key] || 'bg-neutral-500'}
                              style={{ width: `${(cnt / subTotal) * 100}%` }}
                              title={`${key}: ${cnt} (${Math.round((cnt / subTotal) * 100)}%)`}
                            />
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {orderedStatuses.map((status) => {
                          const cnt = subCounts[status] ?? 0;
                          const pct = Math.round((cnt / subTotal) * 100);
                          return (
                            <div
                              key={status}
                              className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900/60"
                            >
                              <StatusBadge status={status} />
                              <span className="font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {cnt}
                                <span className="ml-1 text-[10px] font-normal text-neutral-400">
                                  ({pct}%)
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </Card>
                </div>

                <Card
                  title="Recent payments"
                  noPadding
                  action={
                    <Link
                      href="/club/finance"
                      className="text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
                    >
                      View all
                    </Link>
                  }
                >
                  {/* Mobile payment cards */}
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800 sm:hidden">
                    {data.recentPayments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3.5 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-mono font-medium text-neutral-950 dark:text-white">
                            {p.paymentRef}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                            {p.obligationType.replace(/_/g, ' ').toLowerCase()} ·{' '}
                            {formatDateShort(p.createdAt)}
                          </p>
                        </div>
                        <div className="shrink-0 space-y-1 text-right">
                          <p className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {formatNaira(p.amountMinor, currency)}
                          </p>
                          <StatusBadge status={p.status} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                          <th className="px-5 py-3">Reference</th>
                          <th className="px-5 py-3">Type</th>
                          <th className="px-5 py-3">Method</th>
                          <th className="px-5 py-3">Amount</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                        {data.recentPayments.map((p) => (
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
                            <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {formatNaira(p.amountMinor, currency)}
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusBadge status={p.status} />
                            </td>
                            <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                              {formatDateTimeShort(p.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}
          </div>
        );
      }}
    </AppShell>
  );
}
