'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Minus, Plus, Search, ShoppingBag, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  AvatarBadge,
  Card,
  EmptyState,
  SegmentedTabs,
  StateDimensionStrip,
  StatusBadge,
  apiFetch,
  formatNaira,
} from '@/components/ui';

export default function WaiterWorkspacePage() {
  const [mode, setMode] = useState<'pos' | 'tabs'>('pos');
  const [members, setMembers] = useState<any[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMember, setSelectedMember] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>('');
  const [dockets, setDockets] = useState<any[]>([]);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [isGuest, setIsGuest] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [payDocket, setPayDocket] = useState<any | null>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'POS_CARD' | 'BANK_TRANSFER'>('POS_CARD');
  const [payAmountMajor, setPayAmountMajor] = useState('');
  const [payRef, setPayRef] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [mRes, cRes, dRes] = await Promise.all([
        apiFetch<{ members: any[] }>('/api/club/members'),
        apiFetch<{ categories: any[]; products: any[] }>('/api/club/hospitality/catalogue'),
        apiFetch<{ dockets: any[] }>('/api/club/hospitality/dockets'),
      ]);
      setMembers(mRes.members);
      setCategories(cRes.categories || []);
      setProducts(cRes.products.filter((p) => p.isActive && p.isAvailable));
      setDockets(dRes.dockets);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredMembers = members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return `${m.memberId} ${m.fullName}`.toLowerCase().includes(q);
  });

  const visibleProducts = activeCategoryId
    ? products.filter((p) => p.categoryId === activeCategoryId)
    : products;

  function updateQty(productId: string, delta: number) {
    setBasket((prev) => {
      const next = (prev[productId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  }

  const basketItems = Object.entries(basket)
    .map(([pid, qty]) => ({ product: products.find((p) => p.id === pid), qty }))
    .filter((x) => x.product && x.qty > 0);
  const basketTotalMinor = basketItems.reduce(
    (s, x) => s + Number(x.product.unitPriceMinor) * x.qty,
    0
  );

  async function handleSubmitOrder() {
    if (!selectedMember) {
      setMsg({ type: 'error', text: 'Select a member first.' });
      return;
    }
    if (!basketItems.length) return;
    setSubmitting(true);
    try {
      const idempotencyKey = `waiter-${selectedMember.id}-${Date.now()}`;
      const res = await apiFetch<{ order: { orderRef: string } }>('/api/club/hospitality/orders', {
        method: 'POST',
        body: JSON.stringify({
          memberUuid: selectedMember.id,
          items: basketItems.map((x) => ({ productId: x.product.id, quantity: x.qty })),
          isGuestOrder: isGuest,
          guestName: isGuest ? guestName : undefined,
          notes: orderNotes || undefined,
          idempotencyKey,
        }),
      });
      setMsg({ type: 'success', text: `Order ${res.order.orderRef} submitted.` });
      setBasket({});
      setIsGuest(false);
      setGuestName('');
      setOrderNotes('');
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestClosure(docketId: string) {
    try {
      await apiFetch(`/api/club/hospitality/dockets/${docketId}/request-closure`, {
        method: 'POST',
      });
      setMsg({ type: 'success', text: 'Bill requested.' });
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payDocket) return;
    try {
      await apiFetch(`/api/club/hospitality/dockets/${payDocket.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amountMinor: Math.round(Number(payAmountMajor) * 100),
          method: payMethod,
          providerReference: payRef || undefined,
        }),
      });
      setMsg({
        type: 'success',
        text: `Submitted payment for ${payDocket.docketRef}.`,
      });
      setPayDocket(null);
      setPayRef('');
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const activeDockets = dockets.filter((d) =>
    [
      'OPEN',
      'BILL_CLOSURE_REQUESTED',
      'AWAITING_PAYMENT',
      'PARTIALLY_PAID',
      'PAYMENT_VERIFICATION',
    ].includes(d.status)
  );

  return (
    <AppShell
      title="Waiter"
      headerAction={
        <SegmentedTabs
          value={mode}
          onChange={setMode}
          tabs={[
            { id: 'pos', label: 'New order' },
            { id: 'tabs', label: 'Active tabs', count: activeDockets.length },
          ]}
        />
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          {mode === 'pos' && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-7">
                <Card title="1. Member">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-neutral-400" />
                    <input
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search Member ID or name..."
                      className="min-h-11 w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-4 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                  </div>

                  <div className="mt-3.5 grid max-h-52 gap-2.5 overflow-y-auto sm:grid-cols-2">
                    {filteredMembers.map((m) => {
                      const active = selectedMember?.id === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMember(m)}
                          className={`min-h-11 flex items-center gap-3 rounded-lg border p-3 text-left transition ${
                            active
                              ? 'border-neutral-950 bg-neutral-100 dark:border-white dark:bg-neutral-800'
                              : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900'
                          }`}
                        >
                          <AvatarBadge name={m.fullName} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                                {m.memberId}
                              </span>
                              <StatusBadge status={m.standing} />
                            </div>
                            <p className="mt-0.5 truncate text-xs font-medium text-neutral-700 dark:text-neutral-300">
                              {m.fullName}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {selectedMember && (
                    <div className="mt-4 space-y-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                      <span className="text-xs font-semibold text-neutral-950 dark:text-white">
                        {selectedMember.fullName} ({selectedMember.memberId})
                      </span>
                      <StateDimensionStrip
                        standing={selectedMember.standing}
                        subscriptionStatus={selectedMember.subscriptionStatus}
                        accessEligibility={selectedMember.accessEligibility}
                        outstandingMinor={selectedMember.outstandingHospitalityMinor}
                      />
                    </div>
                  )}
                </Card>

                <Card
                  title="2. Drinks"
                  action={
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveCategoryId('')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                          !activeCategoryId
                            ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400'
                        }`}
                      >
                        All
                      </button>
                      {categories.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setActiveCategoryId(c.id)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                            activeCategoryId === c.id
                              ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400'
                          }`}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  }
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    {visibleProducts.map((p) => {
                      const qty = basket[p.id] || 0;
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between rounded-lg border p-3.5 transition ${
                            qty > 0
                              ? 'border-neutral-950 bg-neutral-50 dark:border-white dark:bg-neutral-900'
                              : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141414]'
                          }`}
                        >
                          <div className="pr-3">
                            <p className="text-sm font-medium text-neutral-950 dark:text-white">
                              {p.name}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                              {formatNaira(p.unitPriceMinor)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateQty(p.id, -1)}
                              className="flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                              aria-label={`Remove ${p.name}`}
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="w-6 text-center font-mono text-sm font-semibold tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(p.id, 1)}
                              className="flex h-11 w-11 items-center justify-center rounded-lg bg-neutral-950 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                              aria-label={`Add ${p.name}`}
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>

              <div className="lg:sticky lg:top-20 lg:col-span-5">
                <Card
                  title="3. Order ticket"
                  action={<ShoppingBag className="h-4 w-4 text-neutral-400" />}
                >
                  <div className="space-y-4">
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2 text-xs font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                      <input
                        type="checkbox"
                        checked={isGuest}
                        onChange={(e) => setIsGuest(e.target.checked)}
                      />
                      <UserPlus className="h-3.5 w-3.5 text-neutral-500" />
                      Guest order (billed to member)
                    </label>

                    {isGuest && (
                      <input
                        required
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Guest name *"
                        className="min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                      />
                    )}

                    <input
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Table or note (optional)"
                      className="min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                    />

                    <div className="divide-y divide-neutral-100 border-t border-neutral-200 pt-2 dark:divide-neutral-800 dark:border-neutral-800">
                      {basketItems.map((x) => (
                        <div key={x.product.id} className="flex justify-between py-2 text-xs">
                          <span className="font-medium text-neutral-800 dark:text-neutral-200">
                            {x.qty} × {x.product.name}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                            {formatNaira(x.product.unitPriceMinor * x.qty)}
                          </span>
                        </div>
                      ))}
                      {basketItems.length === 0 && (
                        <p className="py-5 text-center text-xs text-neutral-400">
                          No items selected.
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
                      <span className="text-xs font-medium text-neutral-500">Total</span>
                      <span className="font-mono text-xl font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(basketTotalMinor)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={submitting || !selectedMember || !basketItems.length}
                      onClick={handleSubmitOrder}
                      className="min-h-11 w-full rounded-lg bg-neutral-950 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                    >
                      {submitting ? 'Submitting...' : 'Submit order'}
                    </button>
                  </div>
                </Card>
              </div>
            </div>
          )}

          {mode === 'tabs' && (
            <div className="grid gap-4 md:grid-cols-2">
              {activeDockets.map((d) => (
                <Card
                  key={d.id}
                  title={`${d.memberName} (${d.memberId})`}
                  subtitle={`${d.docketRef} · ${d.operatingDate}`}
                  action={<StatusBadge status={d.status} />}
                >
                  <div className="space-y-4">
                    <div className="space-y-1.5 text-xs">
                      {(d.lines ?? [])
                        .filter((l: any) => l.status !== 'CANCELLED')
                        .map((l: any) => (
                          <div
                            key={l.id}
                            className="flex justify-between text-neutral-700 dark:text-neutral-300"
                          >
                            <span>
                              {l.qtyIssued} × {l.productNameSnapshot}
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {formatNaira(l.lineTotalMinor)}
                            </span>
                          </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
                      <span className="font-mono text-base font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {formatNaira(d.runningTotalMinor)}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {d.status === 'OPEN' && (
                          <button
                            onClick={() => handleRequestClosure(d.id)}
                            className="min-h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
                          >
                            Request bill
                          </button>
                        )}
                        {(d.status === 'AWAITING_PAYMENT' || d.status === 'PARTIALLY_PAID') && (
                          <button
                            onClick={() => {
                              setPayDocket(d);
                              setPayAmountMajor(
                                String((d.bill?.remainingMinor ?? d.runningTotalMinor) / 100)
                              );
                            }}
                            className="min-h-11 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                          >
                            Record payment
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
              {activeDockets.length === 0 && (
                <div className="md:col-span-2">
                  <EmptyState icon={<ShoppingBag className="h-5 w-5" />} title="No active tabs" />
                </div>
              )}
            </div>
          )}

          {payDocket && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleRecordPayment}
                className="w-full max-w-md space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Record payment · {payDocket.docketRef}
                </h3>
                <AlertBanner
                  type="info"
                  message="Submitted payments require finance verification to settle."
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Method
                    </label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as any)}
                      className="mt-1.5 min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                    >
                      <option value="POS_CARD">POS / Card</option>
                      <option value="CASH">Cash</option>
                      <option value="BANK_TRANSFER">Bank transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Amount (NGN)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={payAmountMajor}
                      onChange={(e) => setPayAmountMajor(e.target.value)}
                      className="mt-1.5 min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Reference
                  </label>
                  <input
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="POS-SLIP-1234"
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPayDocket(null)}
                    className="min-h-11 rounded-lg border border-neutral-200 px-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-11 rounded-lg bg-neutral-950 px-5 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Submit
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
