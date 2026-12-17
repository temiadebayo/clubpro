'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Building2, LifeBuoy, Plus, Receipt, Shield } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  ConfirmModal,
  Drawer,
  KpiCard,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

type TenantRow = {
  id: string;
  slug: string;
  shortCode: string;
  displayName: string;
  legalName: string;
  lifecycleStatus: string;
  planCode: string;
  planName: string;
  enabledModules: string[];
  memberCount: number;
  maxMembers: number;
  supportTier: string;
  timezone: string;
  currency: string;
  primaryContactEmail: string;
};

type OpsDashboard = {
  summary: {
    totalTenants: number;
    statusCounts: Record<string, number>;
    totalSaasBilledMinor: number;
    totalSaasCollectedMinor: number;
    failedAccessSyncCount: number;
    failedNotificationCount: number;
  };
  tenants: TenantRow[];
  plans: Array<{
    id: string;
    code: string;
    name: string;
    annualFeeMinor: number;
    defaultModules: string[];
  }>;
  recentInvoices: Array<any>;
  recentSupportSessions: Array<any>;
};

const ALL_MODS = [
  'membership',
  'subscriptions',
  'payments',
  'access_control',
  'hospitality',
  'member_portal',
  'notifications',
  'reporting',
];

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function OpsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<'tenants' | 'billing' | 'support' | 'jobs'>('tenants');
  const [data, setData] = useState<OpsDashboard | null>(null);
  const [invoices, setInvoices] = useState<Array<any>>([]);
  const [jobsData, setJobsData] = useState<{
    failedSyncs: any[];
    failedNotifications: any[];
    auditLogs: any[];
  } | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [provOpen, setProvOpen] = useState(false);
  const [provForm, setProvForm] = useState({
    slug: '',
    shortCode: '',
    legalName: '',
    displayName: '',
    planCode: 'PROFESSIONAL',
    primaryContactName: '',
    primaryContactEmail: '',
    primaryContactPhone: '+2348000000000',
    initialAdminEmail: '',
    initialAdminName: '',
    initialAdminPassword: 'ClubPro2026!',
  });

  const [invDrawerOpen, setInvDrawerOpen] = useState(false);
  const [invForm, setInvForm] = useState({
    tenantId: '',
    description: 'Annual Club Pro SaaS Licence Renewal',
    type: 'ANNUAL_LICENCE',
    amountMajor: '3200000',
  });

  const [lifecycleTarget, setLifecycleTarget] = useState<{
    tenant: TenantRow;
    targetStatus: string;
  } | null>(null);

  const [entitlementTarget, setEntitlementTarget] = useState<TenantRow | null>(null);
  const [entModules, setEntModules] = useState<string[]>([]);
  const [entPlan, setEntPlan] = useState('CORE');

  const [supportForm, setSupportForm] = useState({
    tenantId: '',
    ticketRef: 'SUP-2026-041',
    purpose: 'Investigate subscription sync and report totals',
    durationMinutes: 30,
  });

  const [payInvoiceTarget, setPayInvoiceTarget] = useState<any | null>(null);
  const [payAmountMajor, setPayAmountMajor] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const dash = await apiFetch<OpsDashboard>('/api/ops/dashboard');
      setData(dash);
      if (dash.tenants.length && !supportForm.tenantId) {
        setSupportForm((s) => ({ ...s, tenantId: dash.tenants[0].id }));
        setInvForm((f) => ({ ...f, tenantId: dash.tenants[0].id }));
      }
      const [invRes, jobRes] = await Promise.all([
        apiFetch<{ invoices: any[] }>('/api/ops/billing/invoices').catch(() => ({
          invoices: dash.recentInvoices,
        })),
        apiFetch<{ failedSyncs: any[]; failedNotifications: any[]; auditLogs: any[] }>(
          '/api/ops/jobs'
        ).catch(() => null),
      ]);
      setInvoices(invRes.invoices);
      if (jobRes) setJobsData(jobRes);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, [supportForm.tenantId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleProvision(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/ops/tenants', {
        method: 'POST',
        body: JSON.stringify(provForm),
      });
      setMsg({ type: 'success', text: `Provisioned "${provForm.displayName}".` });
      setProvOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleLifecycleConfirm(reason: string) {
    if (!lifecycleTarget) return;
    try {
      await apiFetch(`/api/ops/tenants/${lifecycleTarget.tenant.id}/lifecycle`, {
        method: 'POST',
        body: JSON.stringify({ lifecycleStatus: lifecycleTarget.targetStatus, reason }),
      });
      setMsg({
        type: 'success',
        text: `${lifecycleTarget.tenant.displayName} updated to ${lifecycleTarget.targetStatus}.`,
      });
      setLifecycleTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleSaveEntitlements() {
    if (!entitlementTarget) return;
    try {
      await apiFetch(`/api/ops/tenants/${entitlementTarget.id}/entitlements`, {
        method: 'PATCH',
        body: JSON.stringify({
          planCode: entPlan,
          enabledModules: entModules,
          reason: 'Updated via Operations Console',
        }),
      });
      setMsg({
        type: 'success',
        text: `Updated modules for ${entitlementTarget.displayName}.`,
      });
      setEntitlementTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleStartSupport(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ redirectTo: string }>('/api/ops/support-sessions', {
        method: 'POST',
        body: JSON.stringify(supportForm),
      });
      router.push(res.redirectTo || '/club');
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    try {
      const now = new Date();
      const nextYear = new Date(now);
      nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);
      await apiFetch('/api/ops/billing/invoices', {
        method: 'POST',
        body: JSON.stringify({
          tenantId: invForm.tenantId,
          termStart: now.toISOString(),
          termEnd: nextYear.toISOString(),
          dueAt: new Date(now.getTime() + 14 * 86_400_000).toISOString(),
          lineItems: [
            {
              type: invForm.type,
              description: invForm.description,
              amountMinor: Math.round(Number(invForm.amountMajor) * 100),
            },
          ],
        }),
      });
      setMsg({ type: 'success', text: 'SaaS invoice issued.' });
      setInvDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRecordSaasPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoiceTarget) return;
    try {
      await apiFetch(`/api/ops/billing/invoices/${payInvoiceTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amountMinor: Math.round(Number(payAmountMajor) * 100),
          method: 'BANK_TRANSFER',
          notes: 'Recorded in Club Pro billing ledger',
        }),
      });
      setMsg({ type: 'success', text: `Recorded payment for ${payInvoiceTarget.invoiceRef}.` });
      setPayInvoiceTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRunJobs(tenantId: string) {
    try {
      const res = await apiFetch<any>('/api/ops/jobs', {
        method: 'POST',
        body: JSON.stringify({ tenantId }),
      });
      setMsg({
        type: 'success',
        text: `Sweep complete: ${res.subscriptionSweep.evaluated} evaluated, ${res.retriedSyncs.length} retries.`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  return (
    <AppShell
      title="Operations"
      headerAction={
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setInvDrawerOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <Receipt className="h-3.5 w-3.5" /> Issue invoice
          </button>
          <button
            onClick={() => setProvOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Plus className="h-3.5 w-3.5" /> New club
          </button>
        </div>
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          {data && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label="Clubs"
                value={data.summary.totalTenants}
                hint={`${data.summary.statusCounts.ACTIVE ?? 0} active · ${data.summary.statusCounts.PILOT_TRIAL ?? 0} trial`}
                icon={<Building2 className="h-4 w-4" />}
              />
              <KpiCard
                label="SaaS billed"
                value={formatNaira(data.summary.totalSaasBilledMinor)}
                hint="Platform ledger"
                icon={<Receipt className="h-4 w-4" />}
              />
              <KpiCard
                label="SaaS collected"
                value={formatNaira(data.summary.totalSaasCollectedMinor)}
                hint={`${Math.round((data.summary.totalSaasCollectedMinor / Math.max(1, data.summary.totalSaasBilledMinor)) * 100)}% collected`}
                progress={Math.round(
                  (data.summary.totalSaasCollectedMinor /
                    Math.max(1, data.summary.totalSaasBilledMinor)) *
                    100
                )}
                icon={<Shield className="h-4 w-4" />}
              />
              <KpiCard
                label="Sync exceptions"
                value={data.summary.failedAccessSyncCount + data.summary.failedNotificationCount}
                hint={`${data.summary.failedAccessSyncCount} access · ${data.summary.failedNotificationCount} notice`}
                icon={<AlertTriangle className="h-4 w-4" />}
              />
            </div>
          )}

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'tenants', label: 'Clubs', count: data?.tenants.length },
              { id: 'billing', label: 'Billing', count: invoices.length },
              { id: 'support', label: 'Support' },
              { id: 'jobs', label: 'Jobs' },
            ]}
          />

          {tab === 'tenants' && data && (
            <Card title="Subscribed clubs" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Club</th>
                      <th className="px-5 py-3">Plan &amp; capacity</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Modules</th>
                      <th className="px-5 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {data.tenants.map((t) => {
                      const pct = Math.min(100, Math.round((t.memberCount / Math.max(1, t.maxMembers)) * 100));
                      return (
                        <tr
                          key={t.id}
                          className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                        >
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-neutral-950 dark:text-white">
                              {t.displayName}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                              {t.slug} · {t.shortCode}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 min-w-[180px]">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-neutral-800 dark:text-neutral-200">
                                {t.planName}
                              </span>
                              <span className="font-mono text-neutral-500 dark:text-neutral-400">
                                {t.memberCount}/{t.maxMembers}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                              <div
                                className="h-full rounded-full bg-neutral-900 dark:bg-white"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={t.lifecycleStatus} />
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex max-w-xs flex-wrap gap-1">
                              {t.enabledModules.map((m) => (
                                <span
                                  key={m}
                                  className="rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400"
                                >
                                  {m}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                onClick={() => {
                                  setEntitlementTarget(t);
                                  setEntPlan(t.planCode);
                                  setEntModules(t.enabledModules);
                                }}
                                className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
                              >
                                Modules
                              </button>
                              {t.lifecycleStatus !== 'ACTIVE' && (
                                <button
                                  onClick={() => setLifecycleTarget({ tenant: t, targetStatus: 'ACTIVE' })}
                                  className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                                >
                                  Activate
                                </button>
                              )}
                              {t.lifecycleStatus !== 'RESTRICTED' && (
                                <button
                                  onClick={() =>
                                    setLifecycleTarget({ tenant: t, targetStatus: 'RESTRICTED' })
                                  }
                                  className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                                >
                                  Restrict
                                </button>
                              )}
                              {t.lifecycleStatus !== 'SUSPENDED' && (
                                <button
                                  onClick={() =>
                                    setLifecycleTarget({ tenant: t, targetStatus: 'SUSPENDED' })
                                  }
                                  className="rounded-lg bg-neutral-950 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                                >
                                  Suspend
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'billing' && (
            <Card title="SaaS invoices" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Invoice ref</th>
                      <th className="px-5 py-3">Club</th>
                      <th className="px-5 py-3">Total</th>
                      <th className="px-5 py-3">Paid</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {invoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                      >
                        <td className="px-5 py-3.5 font-mono font-medium text-neutral-950 dark:text-white">
                          {inv.invoiceRef}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-neutral-800 dark:text-neutral-200">
                          {inv.tenantName || inv.tenantId}
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums">
                          {formatNaira(inv.totalMinor)}
                        </td>
                        <td className="px-5 py-3.5 font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                          {formatNaira(inv.paidMinor)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={inv.status} />
                        </td>
                        <td className="px-5 py-3.5">
                          {inv.status !== 'PAID' && (
                            <button
                              onClick={() => {
                                setPayInvoiceTarget(inv);
                                setPayAmountMajor(String((inv.totalMinor - inv.paidMinor) / 100));
                              }}
                              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                            >
                              Record payment
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'support' && data && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card title="Start support session">
                <form onSubmit={handleStartSupport} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Club
                    </label>
                    <select
                      value={supportForm.tenantId}
                      onChange={(e) => setSupportForm({ ...supportForm, tenantId: e.target.value })}
                      className={inputCls}
                    >
                      {data.tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Ticket ref *
                    </label>
                    <input
                      required
                      value={supportForm.ticketRef}
                      onChange={(e) => setSupportForm({ ...supportForm, ticketRef: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Purpose *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={supportForm.purpose}
                      onChange={(e) => setSupportForm({ ...supportForm, purpose: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
                  >
                    <LifeBuoy className="h-3.5 w-3.5" /> Start session
                  </button>
                </form>
              </Card>

              <Card title="Support log">
                <div className="space-y-2.5">
                  {data.recentSupportSessions.map((ss) => (
                    <div
                      key={ss.id}
                      className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                          {ss.ticketRef}
                        </span>
                        <StatusBadge status={ss.status} />
                      </div>
                      <p className="mt-1 text-neutral-700 dark:text-neutral-300">{ss.purpose}</p>
                      <p className="mt-1 text-[11px] text-neutral-500">
                        {formatDateTimeShort(ss.startedAt)} — {formatDateTimeShort(ss.expiresAt)}
                      </p>
                    </div>
                  ))}
                  {data.recentSupportSessions.length === 0 && (
                    <p className="py-4 text-center text-xs text-neutral-500">No support sessions.</p>
                  )}
                </div>
              </Card>
            </div>
          )}

          {tab === 'jobs' && data && (
            <div className="space-y-5">
              <Card title="Maintenance sweep">
                <div className="flex flex-wrap gap-2.5">
                  {data.tenants.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => handleRunJobs(t.id)}
                      className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      Run sweep · {t.displayName}
                    </button>
                  ))}
                </div>
              </Card>

              {jobsData && (
                <div className="grid gap-5 lg:grid-cols-2">
                  <Card title="Failed sync queue">
                    {jobsData.failedSyncs.length === 0 ? (
                      <p className="py-4 text-center text-xs text-neutral-500">No failed syncs.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {jobsData.failedSyncs.map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-neutral-300 bg-neutral-50 p-3.5 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                          >
                            <p className="font-medium text-neutral-950 dark:text-white">
                              {ev.tenantName} · {ev.targetEligibility}
                            </p>
                            <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                              {ev.errorMessage}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                  <Card title="Platform audit">
                    <div className="max-h-96 space-y-2.5 overflow-y-auto">
                      {jobsData.auditLogs.map((a) => (
                        <div
                          key={a.id}
                          className="border-b border-neutral-100 pb-2.5 text-xs dark:border-neutral-800"
                        >
                          <div className="flex justify-between">
                            <span className="font-mono font-medium text-neutral-950 dark:text-white">
                              {a.action}
                            </span>
                            <span className="text-neutral-400">{formatDateShort(a.createdAt)}</span>
                          </div>
                          <p className="mt-0.5 text-neutral-500 dark:text-neutral-400">
                            {a.actorName} · {a.targetLabel}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              )}
            </div>
          )}

          <Drawer open={provOpen} onClose={() => setProvOpen(false)} title="New club" size="lg">
            <form onSubmit={handleProvision} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Display name *
                </label>
                <input
                  required
                  value={provForm.displayName}
                  onChange={(e) => setProvForm({ ...provForm, displayName: e.target.value })}
                  placeholder="Ikoyi Club 1938"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Legal name *
                </label>
                <input
                  required
                  value={provForm.legalName}
                  onChange={(e) => setProvForm({ ...provForm, legalName: e.target.value })}
                  placeholder="Ikoyi Club 1938 Trustees"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Slug *
                </label>
                <input
                  required
                  value={provForm.slug}
                  onChange={(e) => setProvForm({ ...provForm, slug: e.target.value.toLowerCase() })}
                  placeholder="ikoyi-club"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Short code *
                </label>
                <input
                  required
                  value={provForm.shortCode}
                  onChange={(e) =>
                    setProvForm({ ...provForm, shortCode: e.target.value.toUpperCase() })
                  }
                  placeholder="IKC"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Package *
                </label>
                <select
                  value={provForm.planCode}
                  onChange={(e) => setProvForm({ ...provForm, planCode: e.target.value })}
                  className={inputCls}
                >
                  <option value="CORE">Core (₦1,800,000/yr)</option>
                  <option value="PROFESSIONAL">Professional (₦3,200,000/yr)</option>
                  <option value="ENTERPRISE">Enterprise (₦5,000,000/yr)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Contact name *
                </label>
                <input
                  required
                  value={provForm.primaryContactName}
                  onChange={(e) => setProvForm({ ...provForm, primaryContactName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Contact email *
                </label>
                <input
                  type="email"
                  required
                  value={provForm.primaryContactEmail}
                  onChange={(e) => setProvForm({ ...provForm, primaryContactEmail: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Admin name *
                </label>
                <input
                  required
                  value={provForm.initialAdminName}
                  onChange={(e) => setProvForm({ ...provForm, initialAdminName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Admin email *
                </label>
                <input
                  type="email"
                  required
                  value={provForm.initialAdminEmail}
                  onChange={(e) => setProvForm({ ...provForm, initialAdminEmail: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Admin password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={provForm.initialAdminPassword}
                  onChange={(e) =>
                    setProvForm({ ...provForm, initialAdminPassword: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setProvOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                >
                  Create club
                </button>
              </div>
            </form>
          </Drawer>

          <Drawer
            open={invDrawerOpen}
            onClose={() => setInvDrawerOpen(false)}
            title="Issue invoice"
            size="md"
          >
            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Club
                </label>
                <select
                  value={invForm.tenantId}
                  onChange={(e) => setInvForm({ ...invForm, tenantId: e.target.value })}
                  className={inputCls}
                >
                  {(data?.tenants ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Line type
                </label>
                <select
                  value={invForm.type}
                  onChange={(e) => setInvForm({ ...invForm, type: e.target.value })}
                  className={inputCls}
                >
                  <option value="ANNUAL_LICENCE">Annual licence</option>
                  <option value="ONBOARDING">Onboarding</option>
                  <option value="INTEGRATION">Integration</option>
                  <option value="SUPPORT">Support</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Description
                </label>
                <input
                  required
                  value={invForm.description}
                  onChange={(e) => setInvForm({ ...invForm, description: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Amount (NGN)
                </label>
                <input
                  type="number"
                  required
                  value={invForm.amountMajor}
                  onChange={(e) => setInvForm({ ...invForm, amountMajor: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setInvDrawerOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                >
                  Issue invoice
                </button>
              </div>
            </form>
          </Drawer>

          {entitlementTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]">
                <h3 className="text-base font-semibold text-neutral-950 dark:text-white">
                  Modules · {entitlementTarget.displayName}
                </h3>
                <div className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Plan
                    </label>
                    <select
                      value={entPlan}
                      onChange={(e) => setEntPlan(e.target.value)}
                      className={inputCls}
                    >
                      <option value="CORE">CORE</option>
                      <option value="PROFESSIONAL">PROFESSIONAL</option>
                      <option value="ENTERPRISE">ENTERPRISE</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Modules
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {ALL_MODS.map((mod) => (
                        <label
                          key={mod}
                          className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                        >
                          <input
                            type="checkbox"
                            checked={entModules.includes(mod)}
                            onChange={(e) =>
                              setEntModules((prev) =>
                                e.target.checked ? [...prev, mod] : prev.filter((m) => m !== mod)
                              )
                            }
                          />
                          <span className="font-mono">{mod}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    onClick={() => setEntitlementTarget(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEntitlements}
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}

          {payInvoiceTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleRecordSaasPayment}
                className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Record payment · {payInvoiceTarget.invoiceRef}
                </h3>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Amount (NGN)
                  </label>
                  <input
                    type="number"
                    required
                    value={payAmountMajor}
                    onChange={(e) => setPayAmountMajor(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPayInvoiceTarget(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Record
                  </button>
                </div>
              </form>
            </div>
          )}

          <ConfirmModal
            open={Boolean(lifecycleTarget)}
            title={`Update ${lifecycleTarget?.tenant.displayName} to ${lifecycleTarget?.targetStatus}?`}
            description="Existing tenant records remain preserved."
            danger={lifecycleTarget?.targetStatus === 'SUSPENDED'}
            reasonRequired
            onCancel={() => setLifecycleTarget(null)}
            onConfirm={handleLifecycleConfirm}
          />
        </div>
      )}
    </AppShell>
  );
}
