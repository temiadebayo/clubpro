'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubAccessPage() {
  const [tab, setTab] = useState<'eligibility' | 'sync' | 'overrides'>('eligibility');
  const [data, setData] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [credModal, setCredModal] = useState<any | null>(null);
  const [credUid, setCredUid] = useState('');

  const [overrideModal, setOverrideModal] = useState<any | null>(null);
  const [overrideEffect, setOverrideEffect] = useState<'PERMITTED' | 'RESTRICTED'>('PERMITTED');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideHours, setOverrideHours] = useState('48');

  const loadAll = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/club/access');
      setData(res);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAssignCredential(e: React.FormEvent) {
    e.preventDefault();
    if (!credModal) return;
    try {
      await apiFetch('/api/club/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'assign_credential',
          memberUuid: credModal.memberUuid,
          credentialUid: credUid,
        }),
      });
      setMsg({ type: 'success', text: `Credential mapped for ${credModal.memberId}.` });
      setCredModal(null);
      setCredUid('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreateOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!overrideModal) return;
    try {
      const expiresAt = new Date(Date.now() + Number(overrideHours) * 3_600_000).toISOString();
      await apiFetch('/api/club/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create_override',
          memberUuid: overrideModal.memberUuid,
          overrideEffect,
          reason: overrideReason,
          expiresAt,
        }),
      });
      setMsg({ type: 'success', text: `Override applied for ${overrideModal.memberId}.` });
      setOverrideModal(null);
      setOverrideReason('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRevokeOverride(overrideId: string) {
    try {
      await apiFetch('/api/club/access', {
        method: 'POST',
        body: JSON.stringify({
          action: 'revoke_override',
          overrideId,
          reason: 'Revoked via Access Control Workspace',
        }),
      });
      setMsg({ type: 'success', text: 'Override revoked.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRetrySync(eventId: string) {
    try {
      const res = await apiFetch<{ event: any }>('/api/club/access', {
        method: 'POST',
        body: JSON.stringify({ action: 'retry_sync', eventId }),
      });
      setMsg({
        type: res.event.status === 'SYNCED' ? 'success' : 'error',
        text:
          res.event.status === 'SYNCED'
            ? 'Sync retry succeeded.'
            : `Sync retry failed: ${res.event.errorMessage}`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleReconcile() {
    try {
      const res = await apiFetch<any>('/api/club/access', {
        method: 'POST',
        body: JSON.stringify({ action: 'reconcile' }),
      });
      setMsg({
        type: res.discrepancyCount === 0 ? 'success' : 'error',
        text: `Checked ${res.checkedCount} members · ${res.discrepancyCount} discrepancy(ies).`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const failedCount = (data?.syncEvents ?? []).filter((e: any) => e.status === 'FAILED').length;

  return (
    <AppShell
      title="Access"
      headerAction={
        <button
          onClick={handleReconcile}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Reconcile
        </button>
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          {data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white px-5 py-3.5 shadow-card dark:border-neutral-800 dark:bg-[#141414]">
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1.5 font-medium text-neutral-950 dark:text-white">
                    <KeyRound className="h-3.5 w-3.5 text-neutral-400" />
                    <span className="font-mono">{data.policy?.providerType || 'SIMULATED'}</span>
                  </span>
                  <span className="text-neutral-300 dark:text-neutral-700">|</span>
                  <StatusBadge
                    status={data.policy?.simulateFailure ? 'FAILED' : 'ACTIVE'}
                    label={data.policy?.simulateFailure ? 'Simulated outage' : 'Healthy'}
                  />
                </div>
                <SegmentedTabs
                  value={tab}
                  onChange={setTab}
                  tabs={[
                    { id: 'eligibility', label: 'Eligibility', count: data.entries.length },
                    { id: 'sync', label: 'Sync queue', count: failedCount },
                    { id: 'overrides', label: 'Overrides', count: data.overrides.length },
                  ]}
                />
              </div>

              {tab === 'eligibility' && (
                <Card title="Eligibility & credentials" noPadding>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                          <th className="px-5 py-3">Member</th>
                          <th className="px-5 py-3">Credential</th>
                          <th className="px-5 py-3">Eligibility</th>
                          <th className="px-5 py-3">Sync</th>
                          <th className="px-5 py-3">Basis</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                        {data.entries.map((row: any) => (
                          <tr
                            key={row.memberUuid}
                            className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                          >
                            <td className="px-5 py-3.5">
                              <p className="font-medium text-neutral-950 dark:text-white">
                                {row.fullName}
                              </p>
                              <p className="font-mono text-[11px] text-neutral-500">
                                {row.memberId}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-neutral-700 dark:text-neutral-300">
                              {row.credential ? row.credential.credentialUid : 'Not mapped'}
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusBadge status={row.eligibility.effectiveEligibility} />
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusBadge status={row.eligibility.syncState} />
                            </td>
                            <td className="max-w-xs px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                              {row.eligibility.basisSummary}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setCredModal(row);
                                    setCredUid(row.credential?.credentialUid || '');
                                  }}
                                  className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                                >
                                  Map card
                                </button>
                                <button
                                  onClick={() => setOverrideModal(row)}
                                  className="rounded-lg bg-neutral-950 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                                >
                                  Override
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

              {tab === 'sync' && (
                <Card title="Sync events">
                  <div className="space-y-2.5">
                    {data.syncEvents.map((ev: any) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-neutral-200 bg-neutral-50/60 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                              {ev.memberId}
                            </span>
                            <span className="font-medium text-neutral-800 dark:text-neutral-200">
                              {ev.memberName}
                            </span>
                            <span className="text-neutral-400">→</span>
                            <StatusBadge status={ev.targetEligibility} />
                          </div>
                          <p className="text-neutral-600 dark:text-neutral-400">
                            {ev.triggerReason}
                          </p>
                          {ev.errorMessage && (
                            <p className="font-medium text-neutral-950 dark:text-white">
                              {ev.errorMessage}
                            </p>
                          )}
                          <p className="text-[11px] text-neutral-400">
                            Attempts: {ev.attemptCount}/{ev.maxAttempts} ·{' '}
                            {formatDateTimeShort(ev.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <StatusBadge status={ev.status} />
                          {(ev.status === 'FAILED' || ev.status === 'PENDING') && (
                            <button
                              onClick={() => handleRetrySync(ev.id)}
                              className="rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {tab === 'overrides' && (
                <Card title="Manual overrides">
                  <div className="space-y-2.5">
                    {data.overrides.map((ov: any) => (
                      <div
                        key={ov.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-neutral-200 bg-neutral-50/60 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                              {ov.memberId}
                            </span>
                            <span className="font-medium text-neutral-800 dark:text-neutral-200">
                              {ov.memberName}
                            </span>
                            <StatusBadge status={ov.revokedAt ? 'CANCELLED' : ov.overrideEffect} />
                          </div>
                          <p className="mt-1 text-neutral-700 dark:text-neutral-300">{ov.reason}</p>
                          <p className="mt-1 text-[11px] text-neutral-400">
                            Expires {formatDateTimeShort(ov.expiresAt)}
                          </p>
                        </div>
                        {!ov.revokedAt && new Date(ov.expiresAt) > new Date() && (
                          <button
                            onClick={() => handleRevokeOverride(ov.id)}
                            className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                    {data.overrides.length === 0 && (
                      <p className="py-6 text-center text-xs text-neutral-500">No overrides.</p>
                    )}
                  </div>
                </Card>
              )}
            </>
          )}

          {credModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleAssignCredential}
                className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
                  Map credential · {credModal.memberId}
                </h3>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Credential UID *
                  </label>
                  <input
                    required
                    value={credUid}
                    onChange={(e) => setCredUid(e.target.value)}
                    placeholder="RFID-IGC-0999"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCredModal(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Save &amp; sync
                  </button>
                </div>
              </form>
            </div>
          )}

          {overrideModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleCreateOverride}
                className="w-full max-w-md space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <div className="flex items-center gap-2 text-neutral-950 dark:text-white">
                  <ShieldAlert className="h-4 w-4" />
                  <h3 className="text-sm font-semibold">Override · {overrideModal.memberId}</h3>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Effect
                    </label>
                    <select
                      value={overrideEffect}
                      onChange={(e) => setOverrideEffect(e.target.value as any)}
                      className={inputCls}
                    >
                      <option value="PERMITTED">Permitted</option>
                      <option value="RESTRICTED">Restricted</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Hours
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={overrideHours}
                      onChange={(e) => setOverrideHours(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Reason *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Courtesy pass or gate fallback"
                    className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOverrideModal(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Apply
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
