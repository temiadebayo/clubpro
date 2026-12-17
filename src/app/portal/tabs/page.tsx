'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Receipt, Wine } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  EmptyState,
  KpiCard,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatNaira,
} from '@/components/ui';

export default function PortalTabsPage() {
  const [data, setData] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyDocketId, setBusyDocketId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/portal/dashboard');
      setData(res);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRequestClosure(docketId: string) {
    setBusyDocketId(docketId);
    try {
      await apiFetch(`/api/portal/tabs/${docketId}/request-closure`, { method: 'POST' });
      setMsg({ type: 'success', text: 'Bill closure requested.' });
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyDocketId(null);
    }
  }

  return (
    <AppShell title="Tabs">
      {(auth) => {
        const dockets = data?.dockets ?? [];
        const balances = data?.outstandingBalances ?? [];
        const openDockets = dockets.filter((d: any) => d.status === 'OPEN').length;
        const pendingClosures = dockets.filter(
          (d: any) => d.status === 'BILL_CLOSURE_REQUESTED'
        ).length;
        const outstandingMinor = balances
          .filter((b: any) => b.status !== 'SETTLED')
          .reduce((sum: number, b: any) => sum + Number(b.remainingAmountMinor || 0), 0);

        return (
          <div className="space-y-6 animate-fade-in">
            {msg && (
              <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />
            )}

            {data && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <KpiCard
                    label="Open tabs"
                    value={openDockets}
                    icon={<Wine className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Pending closure"
                    value={pendingClosures}
                    icon={<Clock className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Deferred due"
                    value={formatNaira(outstandingMinor, auth.tenant?.currency)}
                    icon={<AlertCircle className="h-4 w-4" />}
                  />
                </div>

                <Card title="Deferred balances">
                  {balances.length === 0 ? (
                    <div className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-neutral-500" />
                      <span>No deferred balances.</span>
                    </div>
                  ) : (
                    <div className="grid gap-3.5 md:grid-cols-2">
                      {balances.map((b: any) => (
                        <div
                          key={b.id}
                          className={`rounded-lg border p-4 ${
                            b.status === 'SETTLED'
                              ? 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141414]'
                              : 'border-neutral-900 bg-neutral-50/80 dark:border-neutral-300 dark:bg-neutral-900'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                                {b.docketRef} / {b.billRef}
                              </p>
                              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                                {b.deferralReason}
                              </p>
                              <p className="mt-1.5 text-[11px] text-neutral-400">
                                Approved {formatDateShort(b.approvedAt)}
                              </p>
                            </div>
                            <StatusBadge status={b.status} />
                          </div>
                          <div className="mt-3.5 flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
                            <span className="text-xs text-neutral-500">Remaining</span>
                            <span className="font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {formatNaira(b.remainingAmountMinor, auth.tenant?.currency)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card title="Dockets">
                  {dockets.length === 0 ? (
                    <EmptyState icon={<Receipt className="h-5 w-5" />} title="No tabs yet" />
                  ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                      {dockets.map((d: any) => (
                        <div
                          key={d.id}
                          className="flex flex-col justify-between overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141414]"
                        >
                          <div>
                            <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50/70 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/50">
                              <div>
                                <span className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                                  {d.docketRef}
                                </span>
                                <p className="mt-0.5 text-[11px] text-neutral-500">
                                  {d.operatingDate}
                                </p>
                              </div>
                              <StatusBadge status={d.status} />
                            </div>

                            <div className="divide-y divide-neutral-100 px-4 py-1.5 dark:divide-neutral-800/80">
                              {(d.lines ?? []).map((l: any) => (
                                <div
                                  key={l.id}
                                  className="flex items-center justify-between py-2 text-xs"
                                >
                                  <span className="text-neutral-800 dark:text-neutral-200">
                                    <span className="mr-1.5 font-mono font-semibold text-neutral-500">
                                      {l.qtyIssued}×
                                    </span>
                                    {l.productNameSnapshot}
                                  </span>
                                  <span className="font-mono font-medium tabular-nums text-neutral-950 dark:text-white">
                                    {formatNaira(l.lineTotalMinor, auth.tenant?.currency)}
                                  </span>
                                </div>
                              ))}
                              {(d.lines ?? []).length === 0 && (
                                <p className="py-3 text-xs text-neutral-400">No items served yet.</p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 bg-neutral-50/70 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/40">
                            <div>
                              <span className="block text-[11px] text-neutral-500">Total</span>
                              <span className="font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {formatNaira(d.runningTotalMinor, auth.tenant?.currency)}
                              </span>
                            </div>

                            {d.status === 'OPEN' && (
                              <button
                                type="button"
                                disabled={busyDocketId === d.id}
                                onClick={() => handleRequestClosure(d.id)}
                                className="rounded-lg bg-neutral-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                              >
                                {busyDocketId === d.id ? 'Sending...' : 'Request bill'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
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
