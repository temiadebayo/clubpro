'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  CalendarClock,
  CreditCard,
  KeyRound,
  Receipt,
  ShieldCheck,
  Wine,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  EmptyState,
  KpiCard,
  StateDimensionStrip,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

export default function PortalHomePage() {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<any>('/api/portal/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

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
        const sub = data?.currentSubscription;
        const daysRemaining = sub
          ? Math.ceil((new Date(sub.expiryDate).getTime() - Date.now()) / 86_400_000)
          : 0;
        const totalPlanDays = sub
          ? Math.max(
              1,
              Math.ceil(
                (new Date(sub.expiryDate).getTime() - new Date(sub.startDate).getTime()) /
                  86_400_000
              )
            )
          : 365;
        const validityPct = sub
          ? Math.max(0, Math.min(100, Math.round((daysRemaining / totalPlanDays) * 100)))
          : 0;

        const outstandingMinor = (data?.outstandingBalances ?? [])
          .filter((b: any) => b.status !== 'SETTLED')
          .reduce((s: number, b: any) => s + Number(b.remainingAmountMinor), 0);
        const unreadNotifs = (data?.notifications ?? []).filter(
          (n: any) => n.channel === 'IN_APP' && !n.readAt
        ).length;
        const openTabsCount = (data?.dockets ?? []).filter(
          (d: any) => d.status === 'OPEN' || d.status === 'BILL_CLOSURE_REQUESTED'
        ).length;
        const currentPlanName =
          data?.subscriptions?.find((s: any) => s.isCurrent)?.planName ||
          data?.category?.name ||
          'Membership';

        return (
          <div className="space-y-6 animate-fade-in">
            {error && <AlertBanner type="error" message={error} />}

            {data && (
              <>
                {(sub?.status === 'EXPIRING_SOON' || sub?.status === 'EXPIRED') && (
                  <AlertBanner
                    type={sub.status === 'EXPIRED' ? 'error' : 'info'}
                    message={
                      sub.status === 'EXPIRED'
                        ? `Subscription expired on ${formatDateShort(sub.expiryDate)}. Renew to restore gate access.`
                        : `Subscription expires on ${formatDateShort(sub.expiryDate)} (${daysRemaining} days left).`
                    }
                  />
                )}

                <div className="grid gap-5 xl:grid-cols-12">
                  {/* Minimal Monochrome Digital Membership Card */}
                  <div className="xl:col-span-5">
                    <div className="flex h-full flex-col justify-between rounded-xl border border-neutral-800 bg-neutral-950 p-6 text-white shadow-card dark:border-neutral-800 dark:bg-[#141414]">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white">
                            <ShieldCheck className="h-4 w-4" />
                          </div>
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
                          {data.member.standing.charAt(0) + data.member.standing.slice(1).toLowerCase()}
                        </span>
                      </div>

                      <div className="my-6 space-y-2">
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

                      <div className="space-y-3 border-t border-white/10 pt-4">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="text-neutral-400">{currentPlanName}</span>
                            <span className="font-mono tabular-nums text-white">
                              {sub
                                ? daysRemaining >= 0
                                  ? `${daysRemaining}d left`
                                  : `${Math.abs(daysRemaining)}d overdue`
                                : 'Inactive'}
                            </span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-white/15">
                            <div
                              className="h-full rounded-full bg-white"
                              style={{ width: `${validityPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
                          <span>
                            Gate:{' '}
                            <strong className="font-medium text-white">
                              {(data.accessState?.effectiveEligibility || 'RESTRICTED')
                                .replace(/_/g, ' ')
                                .toLowerCase()}
                            </strong>
                          </span>
                          <span>Joined {formatDateShort(data.member.dateJoined)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Account Summary */}
                  <div className="xl:col-span-7">
                    <Card
                      className="h-full"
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

                        <div className="grid gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/50 sm:grid-cols-3">
                          <div>
                            <p className="text-[11px] text-neutral-500">Email</p>
                            <p className="mt-1 truncate font-medium text-neutral-950 dark:text-white">
                              {data.member.email || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-neutral-500">Phone</p>
                            <p className="mt-1 font-mono font-medium text-neutral-950 dark:text-white">
                              {data.member.phone || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-neutral-500">Gate basis</p>
                            <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                              {data.accessState?.basisSummary || data.accessState?.syncState || '—'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </Card>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <KpiCard
                    label="Expiry"
                    value={sub ? formatDateShort(sub.expiryDate) : 'None'}
                    hint={
                      sub
                        ? daysRemaining >= 0
                          ? `${daysRemaining} days left`
                          : `${Math.abs(daysRemaining)} days overdue`
                        : 'Inactive'
                    }
                    icon={<CalendarClock className="h-4 w-4" />}
                    progress={sub ? validityPct : undefined}
                  />
                  <KpiCard
                    label="Access"
                    value={
                      (data.accessState?.effectiveEligibility || 'RESTRICTED')
                        .replace(/_/g, ' ')
                        .toLowerCase()
                    }
                    hint={data.accessState?.syncState || 'Not mapped'}
                    icon={<KeyRound className="h-4 w-4" />}
                  />
                  {data.hospitalityEnabled ? (
                    <KpiCard
                      label="Tab balance"
                      value={formatNaira(outstandingMinor, auth.tenant?.currency)}
                      hint={`${openTabsCount} open tab(s)`}
                      icon={<Wine className="h-4 w-4" />}
                    />
                  ) : (
                    <KpiCard
                      label="Receipts"
                      value={data.receipts?.length ?? 0}
                      hint="Verified receipts"
                      icon={<Receipt className="h-4 w-4" />}
                    />
                  )}
                  <KpiCard
                    label="Notices"
                    value={unreadNotifs}
                    hint="Unread"
                    icon={<Bell className="h-4 w-4" />}
                  />
                </div>

                <Card
                  noPadding
                  title="Recent payments"
                  action={
                    <Link
                      href="/portal/payments"
                      className="text-xs font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
                    >
                      View all
                    </Link>
                  }
                >
                  {(data.payments ?? []).length === 0 ? (
                    <div className="p-6">
                      <EmptyState icon={<Receipt className="h-5 w-5" />} title="No payments yet" />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                            <th className="px-5 py-3">Reference</th>
                            <th className="px-5 py-3">Type</th>
                            <th className="px-5 py-3">Method</th>
                            <th className="px-5 py-3">Date</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                          {(data.payments ?? []).slice(0, 6).map((p: any) => (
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
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        );
      }}
    </AppShell>
  );
}
