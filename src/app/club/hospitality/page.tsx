'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Plus, Receipt, Wallet, Wine } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  Drawer,
  KpiCard,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubHospitalityPage() {
  const [tab, setTab] = useState<'overview' | 'catalogue' | 'dockets' | 'eod'>('overview');
  const [dash, setDash] = useState<any | null>(null);
  const [catalogue, setCatalogue] = useState<{ categories: any[]; products: any[] }>({
    categories: [],
    products: [],
  });
  const [dockets, setDockets] = useState<any[]>([]);
  const [eod, setEod] = useState<any | null>(null);
  const [dispositions, setDispositions] = useState<
    Record<string, { disposition: string; note: string }>
  >({});
  const [eodNotes, setEodNotes] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [prodDrawerOpen, setProdDrawerOpen] = useState(false);
  const [prodForm, setProdForm] = useState({
    categoryId: '',
    sku: '',
    name: '',
    priceMajor: '',
  });
  const [editPriceTarget, setEditPriceTarget] = useState<any | null>(null);
  const [newPriceMajor, setNewPriceMajor] = useState('');

  const [deferTarget, setDeferTarget] = useState<any | null>(null);
  const [deferReason, setDeferReason] = useState('');
  const [exceptionReason, setExceptionReason] = useState('');
  const [thresholdWarning, setThresholdWarning] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [dRes, cRes, dckRes, eodRes] = await Promise.all([
        apiFetch<any>('/api/club/hospitality/dashboard'),
        apiFetch<{ categories: any[]; products: any[] }>('/api/club/hospitality/catalogue'),
        apiFetch<{ dockets: any[] }>('/api/club/hospitality/dockets'),
        apiFetch<any>('/api/club/hospitality/eod').catch(() => null),
      ]);
      setDash(dRes);
      setCatalogue(cRes);
      setDockets(dckRes.dockets);
      setEod(eodRes);
      if (cRes.categories.length && !prodForm.categoryId) {
        setProdForm((f) => ({ ...f, categoryId: cRes.categories[0].id }));
      }
      if (eodRes?.unresolvedDockets) {
        const init: Record<string, { disposition: string; note: string }> = {};
        for (const d of eodRes.unresolvedDockets) {
          init[d.id] = { disposition: 'SUPERVISOR_REVIEW', note: '' };
        }
        setDispositions(init);
      }
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, [prodForm.categoryId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/hospitality/catalogue', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: prodForm.categoryId,
          sku: prodForm.sku,
          name: prodForm.name,
          unitPriceMinor: Math.round(Number(prodForm.priceMajor) * 100),
        }),
      });
      setMsg({ type: 'success', text: `Added "${prodForm.name}".` });
      setProdForm({
        categoryId: catalogue.categories[0]?.id || '',
        sku: '',
        name: '',
        priceMajor: '',
      });
      setProdDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleToggleAvailability(prod: any) {
    try {
      await apiFetch('/api/club/hospitality/catalogue', {
        method: 'PATCH',
        body: JSON.stringify({
          id: prod.id,
          isAvailable: !prod.isAvailable,
          reason: 'Availability updated',
        }),
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleUpdatePrice(e: React.FormEvent) {
    e.preventDefault();
    if (!editPriceTarget) return;
    try {
      await apiFetch('/api/club/hospitality/catalogue', {
        method: 'PATCH',
        body: JSON.stringify({
          id: editPriceTarget.id,
          unitPriceMinor: Math.round(Number(newPriceMajor) * 100),
          reason: 'Tariff updated',
        }),
      });
      setMsg({
        type: 'success',
        text: `Updated price for ${editPriceTarget.name}.`,
      });
      setEditPriceTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleDeferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!deferTarget) return;
    try {
      await apiFetch(`/api/club/hospitality/dockets/${deferTarget.id}/defer`, {
        method: 'POST',
        body: JSON.stringify({
          deferralReason: deferReason,
          exceptionReason: exceptionReason || undefined,
        }),
      });
      setMsg({ type: 'success', text: `Deferred ${deferTarget.docketRef}.` });
      setDeferTarget(null);
      setDeferReason('');
      setExceptionReason('');
      setThresholdWarning(null);
      await loadAll();
    } catch (err) {
      const e2 = err as Error & { code?: string };
      if (e2.code === 'CREDIT_THRESHOLD_EXCEEDED') {
        setThresholdWarning(e2.message);
      } else {
        setMsg({ type: 'error', text: e2.message });
      }
    }
  }

  async function handleReopen(docketId: string) {
    const reason = window.prompt('Reason to reopen docket:');
    if (!reason || reason.trim().length < 3) return;
    try {
      await apiFetch(`/api/club/hospitality/dockets/${docketId}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setMsg({ type: 'success', text: 'Docket reopened.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCommitEod(e: React.FormEvent) {
    e.preventDefault();
    if (!eod) return;
    try {
      const items = eod.unresolvedDockets.map((d: any) => ({
        docketId: d.id,
        docketRef: d.docketRef,
        status: d.status,
        disposition: dispositions[d.id]?.disposition || 'SUPERVISOR_REVIEW',
        note: dispositions[d.id]?.note || 'Reviewed at EOD close',
      }));
      await apiFetch('/api/club/hospitality/eod', {
        method: 'POST',
        body: JSON.stringify({
          operatingDate: eod.operatingDate,
          dispositions: items,
          notes: eodNotes || 'EOD reconciliation completed',
        }),
      });
      setMsg({ type: 'success', text: `EOD recorded for ${eod.operatingDate}.` });
      setEodNotes('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const maxDrinkQty = Math.max(
    1,
    ...(dash?.topDrinks ?? []).map((d: any) => Number(d.qtyIssued || 0))
  );

  return (
    <AppShell
      title="Hospitality"
      headerAction={
        <button
          onClick={() => setProdDrawerOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
        >
          <Plus className="h-3.5 w-3.5" /> Add item
        </button>
      }
    >
      {(auth) => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          {dash && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Open dockets"
                value={dash.metrics.activeDocketsCount}
                hint={formatNaira(dash.metrics.activeValueMinor, auth.tenant?.currency)}
                icon={<Wine className="h-4 w-4" />}
              />
              <KpiCard
                label="Awaiting payment"
                value={dash.metrics.awaitingPaymentCount}
                hint={formatNaira(dash.metrics.awaitingValueMinor)}
                icon={<Clock className="h-4 w-4" />}
              />
              <KpiCard
                label="Verified"
                value={formatNaira(dash.metrics.verifiedCollectionsMinor, auth.tenant?.currency)}
                hint="Settled"
                icon={<Receipt className="h-4 w-4" />}
              />
              <KpiCard
                label="Deferred due"
                value={formatNaira(dash.metrics.outstandingTotalMinor, auth.tenant?.currency)}
                hint={`${dash.metrics.pendingOrdersCount} pending order(s)`}
                icon={<Wallet className="h-4 w-4" />}
              />
            </div>
          )}

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'catalogue', label: 'Catalogue', count: catalogue.products.length },
              { id: 'dockets', label: 'Dockets', count: dockets.length },
              { id: 'eod', label: 'End of day' },
            ]}
          />

          {tab === 'overview' && dash && (
            <div className="space-y-5">
              {(() => {
                const verified = Number(dash.metrics.verifiedCollectionsMinor || 0);
                const open = Number(dash.metrics.activeValueMinor || 0);
                const awaiting = Number(dash.metrics.awaitingValueMinor || 0);
                const deferred = Number(dash.metrics.outstandingTotalMinor || 0);
                const mixTotal = Math.max(1, verified + open + awaiting + deferred);
                const segments = [
                  { label: 'Verified', value: verified, cls: 'bg-neutral-950 dark:bg-white' },
                  { label: 'Open tabs', value: open, cls: 'bg-neutral-600 dark:bg-neutral-300' },
                  { label: 'Awaiting pay', value: awaiting, cls: 'bg-neutral-400 dark:bg-neutral-500' },
                  { label: 'Deferred', value: deferred, cls: 'bg-neutral-300 dark:bg-neutral-700' },
                ];
                return (
                  <Card
                    title="Bar revenue mix"
                    action={
                      <span className="font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(verified + open + awaiting + deferred, auth.tenant?.currency)}
                      </span>
                    }
                  >
                    <div className="space-y-3">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                        {segments.map((seg) =>
                          seg.value > 0 ? (
                            <div
                              key={seg.label}
                              className={seg.cls}
                              style={{ width: `${(seg.value / mixTotal) * 100}%` }}
                              title={`${seg.label}: ${formatNaira(seg.value, auth.tenant?.currency)}`}
                            />
                          ) : null
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                        {segments.map((seg) => (
                          <div key={seg.label} className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400">
                              <span className={`h-2 w-2 rounded-sm ${seg.cls}`} />
                              {seg.label}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                              {formatNaira(seg.value, auth.tenant?.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </Card>
                );
              })()}

              <div className="grid gap-5 lg:grid-cols-2">
                <Card
                  title="Top drinks"
                  action={
                    <span className="font-mono text-xs text-neutral-500">
                      {dash.metrics.totalIssuedUnits ??
                        dash.topDrinks.reduce((s: number, d: any) => s + Number(d.qtyIssued || 0), 0)}{' '}
                      issued
                    </span>
                  }
                >
                  <div className="space-y-4">
                    {dash.topDrinks.map((d: any) => {
                      const totalUnits = Math.max(
                        1,
                        dash.metrics.totalIssuedUnits ??
                          dash.topDrinks.reduce((s: number, x: any) => s + Number(x.qtyIssued || 0), 0)
                      );
                      const widthPct = (Number(d.qtyIssued) / maxDrinkQty) * 100;
                      const unitShare = Math.round((Number(d.qtyIssued) / totalUnits) * 100);
                      return (
                        <div key={d.name} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-neutral-950 dark:text-white">
                              {d.name}{' '}
                              <span className="text-neutral-400">({unitShare}%)</span>
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-neutral-700 dark:text-neutral-300">
                              {d.qtyIssued} · {formatNaira(d.revenueMinor, auth.tenant?.currency)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                            <div
                              className="h-full rounded-full bg-neutral-950 dark:bg-white"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {dash.topDrinks.length === 0 && (
                      <p className="py-4 text-center text-xs text-neutral-500">No items served yet.</p>
                    )}
                  </div>
                </Card>

                <Card title="Recent orders">
                  <div className="space-y-2.5">
                    {dash.recentOrders.map((o: any) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50/50 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
                      >
                        <div>
                          <span className="font-mono font-medium text-neutral-950 dark:text-white">
                            {o.orderRef}
                          </span>
                          {o.isGuestOrder && (
                            <span className="ml-2 rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">
                              Guest: {o.guestName}
                            </span>
                          )}
                          <p className="mt-0.5 text-[11px] text-neutral-500">
                            {formatDateTimeShort(o.submittedAt)}
                          </p>
                        </div>
                        <StatusBadge status={o.status} />
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {tab === 'catalogue' && (
            <Card title="Catalogue" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">SKU</th>
                      <th className="px-5 py-3">Item</th>
                      <th className="px-5 py-3">Price</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {catalogue.products.map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5 font-mono text-neutral-600 dark:text-neutral-400">
                          {p.sku}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-neutral-950 dark:text-white">{p.name}</p>
                          <p className="text-[11px] text-neutral-500">{p.categoryName}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {formatNaira(p.unitPriceMinor)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge
                            status={p.isAvailable ? 'ACTIVE' : 'INACTIVE'}
                            label={p.isAvailable ? 'Available' : 'Out of stock'}
                          />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={() => handleToggleAvailability(p)}
                              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                            >
                              {p.isAvailable ? 'Mark out' : 'Restock'}
                            </button>
                            <button
                              onClick={() => {
                                setEditPriceTarget(p);
                                setNewPriceMajor(String(p.unitPriceMinor / 100));
                              }}
                              className="rounded-lg bg-neutral-950 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                            >
                              Edit price
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'dockets' && (
            <Card title="Dockets" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Docket</th>
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Total</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {dockets.map((d) => (
                      <tr key={d.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5 font-mono font-medium text-neutral-950 dark:text-white">
                          {d.docketRef}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-neutral-950 dark:text-white">
                            {d.memberName}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">{d.memberId}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {formatNaira(d.runningTotalMinor)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={d.status} />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end gap-1.5">
                            {(d.status === 'AWAITING_PAYMENT' || d.status === 'PARTIALLY_PAID') && (
                              <button
                                onClick={() => {
                                  setDeferTarget(d);
                                  setThresholdWarning(null);
                                }}
                                className="rounded-lg bg-neutral-950 px-2.5 py-1 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                              >
                                Defer
                              </button>
                            )}
                            {d.status === 'AWAITING_PAYMENT' && (
                              <button
                                onClick={() => handleReopen(d.id)}
                                className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                              >
                                Reopen
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'eod' && eod && (
            <div className="space-y-5">
              <Card
                title={`End of day · ${eod.operatingDate}`}
                subtitle={eod.policy?.eodOpenTabPolicy || 'SUPERVISOR_REVIEW'}
              >
                <form onSubmit={handleCommitEod} className="space-y-5">
                  <div className="grid gap-3 text-xs sm:grid-cols-3">
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                      <span className="text-neutral-500">Unresolved</span>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {eod.unresolvedDockets.length}
                      </p>
                    </div>
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                      <span className="text-neutral-500">Verified</span>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(eod.verifiedCollectionsMinor)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                      <span className="text-neutral-500">Deferred</span>
                      <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(eod.deferredBalancesTotalMinor)}
                      </p>
                    </div>
                  </div>

                  {eod.unresolvedDockets.length > 0 && (
                    <div className="space-y-2.5">
                      {eod.unresolvedDockets.map((d: any) => (
                        <div
                          key={d.id}
                          className="grid items-center gap-3 rounded-lg border border-neutral-200 p-3.5 text-xs dark:border-neutral-800 sm:grid-cols-12"
                        >
                          <div className="sm:col-span-4">
                            <p className="font-mono font-semibold text-neutral-950 dark:text-white">
                              {d.docketRef}
                            </p>
                            <p className="mt-0.5 text-neutral-500">
                              {d.memberName} ({d.memberId}) · {formatNaira(d.runningTotalMinor)}
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <StatusBadge status={d.status} />
                          </div>
                          <div className="sm:col-span-3">
                            <select
                              value={dispositions[d.id]?.disposition || 'SUPERVISOR_REVIEW'}
                              onChange={(e) =>
                                setDispositions({
                                  ...dispositions,
                                  [d.id]: { ...dispositions[d.id], disposition: e.target.value },
                                })
                              }
                              className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                            >
                              <option value="SUPERVISOR_REVIEW">Supervisor review</option>
                              <option value="CARRY_FORWARD">Carry forward</option>
                              <option value="BILLED">Require billing</option>
                              <option value="ESCALATED">Escalate</option>
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <input
                              value={dispositions[d.id]?.note || ''}
                              onChange={(e) =>
                                setDispositions({
                                  ...dispositions,
                                  [d.id]: { ...dispositions[d.id], note: e.target.value },
                                })
                              }
                              placeholder="Note"
                              className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={eodNotes}
                    onChange={(e) => setEodNotes(e.target.value)}
                    placeholder="Closing notes..."
                    className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  />

                  <button
                    type="submit"
                    className="h-9 rounded-lg bg-neutral-950 px-5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                  >
                    Commit EOD
                  </button>
                </form>
              </Card>

              <Card title="EOD history">
                <div className="space-y-2.5 text-xs">
                  {eod.history.map((h: any) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/50 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50"
                    >
                      <div>
                        <p className="font-medium text-neutral-950 dark:text-white">
                          {h.operatingDate} · {h.policyApplied}
                        </p>
                        <p className="mt-0.5 text-neutral-500">
                          Open {h.openDocketsCount} · Awaiting {h.awaitingPaymentCount} · Verifying{' '}
                          {h.pendingVerificationCount}
                        </p>
                      </div>
                      <span className="font-mono text-neutral-500">
                        {formatDateTimeShort(h.reconciledAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          <Drawer
            open={prodDrawerOpen}
            onClose={() => setProdDrawerOpen(false)}
            title="Add item"
            size="md"
          >
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Category
                </label>
                <select
                  value={prodForm.categoryId}
                  onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })}
                  className={inputCls}
                >
                  {catalogue.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  SKU *
                </label>
                <input
                  required
                  value={prodForm.sku}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, sku: e.target.value.toUpperCase() })
                  }
                  placeholder="DRK-GIN"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Name *
                </label>
                <input
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  placeholder="Hendrick's Gin & Tonic"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Price (NGN) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={prodForm.priceMajor}
                  onChange={(e) => setProdForm({ ...prodForm, priceMajor: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProdDrawerOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Add
                </button>
              </div>
            </form>
          </Drawer>

          {editPriceTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleUpdatePrice}
                className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Edit price · {editPriceTarget.name}
                </h3>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newPriceMajor}
                  onChange={(e) => setNewPriceMajor(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditPriceTarget(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Save
                  </button>
                </div>
              </form>
            </div>
          )}

          {deferTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleDeferSubmit}
                className="w-full max-w-md space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Defer {deferTarget.docketRef} · {formatNaira(deferTarget.runningTotalMinor)}
                </h3>
                {thresholdWarning && <AlertBanner type="warning" message={thresholdWarning} />}
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Reason *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={deferReason}
                    onChange={(e) => setDeferReason(e.target.value)}
                    placeholder="Reason for deferment"
                    className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
                {thresholdWarning && (
                  <div>
                    <label className="block text-xs font-medium text-neutral-950 dark:text-white">
                      Credit override reason *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={exceptionReason}
                      onChange={(e) => setExceptionReason(e.target.value)}
                      placeholder="Supervisor approval note"
                      className="mt-1.5 w-full rounded-lg border border-neutral-900 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-300 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeferTarget(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    {thresholdWarning ? 'Approve override' : 'Confirm deferment'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
