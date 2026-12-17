'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Receipt, Wine, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  ConfirmModal,
  EmptyState,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

export default function BarmanWorkspacePage() {
  const [view, setView] = useState<'both' | 'orders' | 'dockets'>('both');
  const [orders, setOrders] = useState<any[]>([]);
  const [dockets, setDockets] = useState<any[]>([]);
  const [issuedQtys, setIssuedQtys] = useState<Record<string, number>>({});
  const [cancelOrderTarget, setCancelOrderTarget] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [oRes, dRes] = await Promise.all([
        apiFetch<{ orders: any[] }>('/api/club/hospitality/orders'),
        apiFetch<{ dockets: any[] }>('/api/club/hospitality/dockets'),
      ]);
      setOrders(oRes.orders);
      setDockets(dRes.dockets);
      const initQtys: Record<string, number> = {};
      for (const o of oRes.orders) {
        for (const l of o.lines || []) {
          initQtys[l.id] = l.qtyOrdered;
        }
      }
      setIssuedQtys((prev) => ({ ...initQtys, ...prev }));
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleIssueOrder(order: any) {
    try {
      const res = await apiFetch<{ docket: { docketRef: string } }>(
        `/api/club/hospitality/orders/${order.id}/issue`,
        {
          method: 'POST',
          body: JSON.stringify({
            issuedLines: order.lines.map((l: any) => ({
              lineId: l.id,
              qtyIssued: issuedQtys[l.id] ?? l.qtyOrdered,
            })),
          }),
        }
      );
      setMsg({
        type: 'success',
        text: `Issued ${order.orderRef} to ${res.docket.docketRef}.`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCancelOrder(reason: string) {
    if (!cancelOrderTarget) return;
    try {
      await apiFetch(`/api/club/hospitality/orders/${cancelOrderTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setMsg({ type: 'success', text: `Cancelled ${cancelOrderTarget.orderRef}.` });
      setCancelOrderTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleGenerateBill(docket: any) {
    try {
      const res = await apiFetch<{ bill: { billRef: string; totalMinor: number } }>(
        `/api/club/hospitality/dockets/${docket.id}/bill`,
        { method: 'POST' }
      );
      setMsg({
        type: 'success',
        text: `Generated bill ${res.bill.billRef} (${formatNaira(res.bill.totalMinor)}).`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleAmendLine(docketId: string, line: any) {
    const newQtyRaw = window.prompt(
      `Quantity for ${line.productNameSnapshot}:`,
      String(line.qtyIssued)
    );
    if (newQtyRaw === null) return;
    const reason = window.prompt('Reason for amendment:');
    if (!reason || reason.trim().length < 3) return;
    try {
      await apiFetch(`/api/club/hospitality/dockets/${docketId}/lines/${line.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ qtyIssued: Number(newQtyRaw), reason }),
      });
      setMsg({ type: 'success', text: `Updated ${line.productNameSnapshot}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const incomingOrders = orders.filter((o) => o.status === 'SUBMITTED');
  const openDockets = dockets.filter((d) =>
    ['OPEN', 'BILL_CLOSURE_REQUESTED', 'AWAITING_PAYMENT'].includes(d.status)
  );

  return (
    <AppShell
      title="Barman"
      headerAction={
        <SegmentedTabs
          value={view}
          onChange={setView}
          tabs={[
            { id: 'both', label: 'Split' },
            { id: 'orders', label: 'Orders', count: incomingOrders.length },
            { id: 'dockets', label: 'Dockets', count: openDockets.length },
          ]}
        />
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          <div className={`grid gap-5 ${view === 'both' ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
            {(view === 'both' || view === 'orders') && (
              <Card title={`Orders (${incomingOrders.length})`}>
                <div className="space-y-3.5">
                  {incomingOrders.map((o) => (
                    <div
                      key={o.id}
                      className="space-y-3.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                            {o.orderRef}
                          </span>
                          <p className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                            {o.memberName} ({o.memberId})
                          </p>
                          {o.isGuestOrder && (
                            <span className="mt-1 inline-block rounded border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">
                              Guest: {o.guestName}
                            </span>
                          )}
                          {o.notes && (
                            <p className="mt-1 text-xs text-neutral-500">{o.notes}</p>
                          )}
                        </div>
                        <span className="text-[11px] text-neutral-500">
                          {formatDateTimeShort(o.submittedAt)}
                        </span>
                      </div>

                      <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                        {o.lines.map((l: any) => (
                          <div key={l.id} className="flex items-center justify-between text-xs">
                            <div>
                              <p className="font-medium text-neutral-950 dark:text-white">
                                {l.productNameSnapshot}
                              </p>
                              <p className="font-mono text-neutral-500">
                                {l.qtyOrdered} × {formatNaira(l.unitPriceSnapshotMinor)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-neutral-500">Issued</span>
                              <input
                                type="number"
                                min={0}
                                max={l.qtyOrdered}
                                value={issuedQtys[l.id] ?? l.qtyOrdered}
                                onChange={(e) =>
                                  setIssuedQtys({
                                    ...issuedQtys,
                                    [l.id]: Number(e.target.value),
                                  })
                                }
                                className="min-h-11 w-16 rounded-lg border border-neutral-200 bg-white px-2 text-center font-mono text-sm font-semibold text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => handleIssueOrder(o)}
                          className="min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-950 px-3 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                        >
                          <Check className="h-3.5 w-3.5" /> Confirm issued
                        </button>
                        <button
                          onClick={() => setCancelOrderTarget(o)}
                          className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                  {incomingOrders.length === 0 && (
                    <EmptyState icon={<Wine className="h-5 w-5" />} title="No pending orders" />
                  )}
                </div>
              </Card>
            )}

            {(view === 'both' || view === 'dockets') && (
              <Card title={`Dockets (${openDockets.length})`}>
                <div className="space-y-3.5">
                  {openDockets.map((d) => (
                    <div
                      key={d.id}
                      className={`space-y-3 rounded-lg border p-4 ${
                        d.status === 'BILL_CLOSURE_REQUESTED'
                          ? 'border-neutral-950 bg-neutral-50 dark:border-white dark:bg-neutral-900'
                          : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141414]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-semibold text-neutral-500">
                            {d.docketRef}
                          </span>
                          <p className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                            {d.memberName} ({d.memberId})
                          </p>
                        </div>
                        <StatusBadge status={d.status} />
                      </div>

                      <div className="space-y-1.5 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
                        {d.lines
                          .filter((l: any) => l.status !== 'CANCELLED')
                          .map((l: any) => (
                            <div key={l.id} className="flex items-center justify-between">
                              <span className="text-neutral-800 dark:text-neutral-200">
                                <strong>{l.qtyIssued}</strong> × {l.productNameSnapshot}{' '}
                                <span className="font-mono text-neutral-400">
                                  ({formatNaira(l.unitPriceSnapshotMinor)})
                                </span>
                              </span>
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                  {formatNaira(l.lineTotalMinor)}
                                </span>
                                {(d.status === 'OPEN' || d.status === 'BILL_CLOSURE_REQUESTED') && (
                                  <button
                                    onClick={() => handleAmendLine(d.id, l)}
                                    className="font-medium text-neutral-600 hover:text-neutral-950 hover:underline dark:text-neutral-400 dark:hover:text-white"
                                  >
                                    Amend
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                      </div>

                      <div className="flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
                        <div>
                          <span className="text-[11px] text-neutral-500">Total</span>
                          <p className="font-mono text-base font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {formatNaira(d.runningTotalMinor)}
                          </p>
                        </div>
                        {(d.status === 'OPEN' || d.status === 'BILL_CLOSURE_REQUESTED') && (
                          <button
                            onClick={() => handleGenerateBill(d)}
                            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                          >
                            <Receipt className="h-3.5 w-3.5" /> Generate bill
                          </button>
                        )}
                        {d.bill && d.status === 'AWAITING_PAYMENT' && (
                          <span className="font-mono text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            {d.bill.billRef}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {openDockets.length === 0 && (
                    <EmptyState icon={<Receipt className="h-5 w-5" />} title="No open dockets" />
                  )}
                </div>
              </Card>
            )}
          </div>

          <ConfirmModal
            open={Boolean(cancelOrderTarget)}
            title={`Cancel order ${cancelOrderTarget?.orderRef}?`}
            description="Only unissued orders can be cancelled."
            danger
            reasonRequired
            onCancel={() => setCancelOrderTarget(null)}
            onConfirm={handleCancelOrder}
          />
        </div>
      )}
    </AppShell>
  );
}
