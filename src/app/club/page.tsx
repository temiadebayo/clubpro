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
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

type ClubDashboardData = {
  membership: {
    totalMembers: number;
    activeStandingMembers: number;
    activeSubscriptions: number;
    expiringSoonCount: number;
    expiredOrGraceCount: number;
    subStatusCounts?: Record<string, number>;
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

const STANDING_SHADES: Record<string, string> = {
  ACTIVE: 'bg-neutral-950 dark:bg-white',
  EXPIRING_SOON: 'bg-neutral-700 dark:bg-neutral-300',
  GRACE_PERIOD: 'bg-neutral-500 dark:bg-neutral-400',
  EXEMPTED: 'bg-neutral-400 dark:bg-neutral-500',
  PENDING_PAYMENT: 'bg-neutral-300 dark:bg-neutral-600',
  EXPIRED: 'bg-neutral-200 dark:bg-neutral-700',
  SUSPENDED: 'bg-neutral-800 dark:bg-neutral-800',
};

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
        const modules = new Set(auth.tenant?.enabledModules ?? []);
        const totalMembers = Math.max(1, data?.membership.totalMembers ?? 1);
        const activeSubPct = data
          ? Math.round((data.membership.activeSubscriptions / totalMembers) * 100)
          : 0;
        const maxMethodMinor = data
          ? Math.max(
              1,
              ...Object.values(data.paymentMethodBreakdown || {}).map(
                (v) => v.verifiedMinor + v.pendingMinor
              )
            )
          : 1;
        const subCounts = data?.membership.subStatusCounts ?? {};
        const subTotal = Math.max(
          1,
          Object.values(subCounts).reduce((a, b) => a + b, 0)
        );

        return (
          <div className="space-y-6">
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
                    hint={`${data.membership.activeStandingMembers} active`}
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
                    value={formatNaira(data.finance.totalCollectionsMinor, auth.tenant?.currency)}
                    hint={`Subs ${formatNaira(data.finance.subscriptionCollectionsMinor)}`}
                    icon={<Receipt className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Deferred & pending"
                    value={formatNaira(
                      data.finance.outstandingBalanceMinor + data.finance.pendingVerificationMinor,
                      auth.tenant?.currency
                    )}
                    hint={`${data.finance.pendingVerificationCount} pending`}
                    icon={<Wallet className="h-4 w-4" />}
                  />
                </div>

                <div className="grid gap-5 lg:grid-cols-12">
                  <Card title="Payment channels" className="lg:col-span-6">
                    <div className="space-y-4">
                      {Object.entries(data.paymentMethodBreakdown || {}).map(([method, stats]) => {
                        const verifiedW = Math.round((stats.verifiedMinor / maxMethodMinor) * 100);
                        const pendingW = Math.round((stats.pendingMinor / maxMethodMinor) * 100);
                        return (
                          <div key={method} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-neutral-800 dark:text-neutral-200">
                                {method.replace(/_/g, ' ').toLowerCase()}{' '}
                                <span className="text-neutral-400">({stats.count})</span>
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {formatNaira(stats.verifiedMinor + stats.pendingMinor)}
                              </span>
                            </div>
                            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                              {verifiedW > 0 && (
                                <div
                                  className="bg-neutral-950 dark:bg-white"
                                  style={{ width: `${verifiedW}%` }}
                                  title={`Verified: ${formatNaira(stats.verifiedMinor)}`}
                                />
                              )}
                              {pendingW > 0 && (
                                <div
                                  className="bg-neutral-400 dark:bg-neutral-500"
                                  style={{ width: `${pendingW}%` }}
                                  title={`Pending: ${formatNaira(stats.pendingMinor)}`}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {Object.keys(data.paymentMethodBreakdown || {}).length === 0 && (
                        <p className="py-4 text-center text-xs text-neutral-500">No payments yet.</p>
                      )}
                    </div>
                  </Card>

                  <Card title="Subscriptions" className="lg:col-span-6">
                    <div className="space-y-5">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                        {Object.entries(STANDING_SHADES).map(([key, shade]) => {
                          const cnt = subCounts[key] ?? 0;
                          if (cnt === 0) return null;
                          return (
                            <div
                              key={key}
                              className={shade}
                              style={{ width: `${(cnt / subTotal) * 100}%` }}
                              title={`${key}: ${cnt}`}
                            />
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {Object.entries(subCounts).map(([status, cnt]) => (
                          <div
                            key={status}
                            className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50/70 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900/60"
                          >
                            <StatusBadge status={status} />
                            <span className="font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {cnt}
                            </span>
                          </div>
                        ))}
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
                  <div className="overflow-x-auto">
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
                              {formatNaira(p.amountMinor, auth.tenant?.currency)}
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
