'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Plus, Search, Upload, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  AvatarBadge,
  Card,
  ConfirmModal,
  Drawer,
  EmptyState,
  SegmentedTabs,
  StateDimensionStrip,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatNaira,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubMembersPage() {
  const [tab, setTab] = useState<'directory' | 'categories' | 'import'>('directory');
  const [members, setMembers] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [standingFilter, setStandingFilter] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'subscriptions' | 'history'>('subscriptions');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [regOpen, setRegOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    memberId: '',
    firstName: '',
    lastName: '',
    categoryId: '',
    email: '',
    phone: '',
    planId: '',
    credentialUid: '',
    portalPassword: '',
  });

  const [catDrawerOpen, setCatDrawerOpen] = useState(false);
  const [catForm, setCatForm] = useState({
    code: '',
    name: '',
    description: '',
    thresholdMajor: '100000',
  });

  const [standingModal, setStandingModal] = useState<{
    memberUuid: string;
    target: string;
  } | null>(null);

  const [importPreview, setImportPreview] = useState<{ batch: any; rows: any[] } | null>(null);
  const [importBatches, setImportBatches] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (standingFilter) qs.set('standing', standingFilter);
      const [mRes, cRes, pRes, bRes] = await Promise.all([
        apiFetch<{ members: any[] }>(`/api/club/members?${qs.toString()}`),
        apiFetch<{ categories: any[] }>('/api/club/members/categories'),
        apiFetch<{ plans: any[] }>('/api/club/subscriptions/plans').catch(() => ({ plans: [] })),
        apiFetch<{ batches: any[] }>('/api/club/members/import').catch(() => ({ batches: [] })),
      ]);
      setMembers(mRes.members);
      setCategories(cRes.categories);
      setPlans(pRes.plans);
      setImportBatches(bRes.batches);
      if (cRes.categories.length && !regForm.categoryId) {
        setRegForm((f) => ({ ...f, categoryId: cRes.categories[0].id }));
      }
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, [search, standingFilter, regForm.categoryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openDetail(memberUuid: string) {
    try {
      const detail = await apiFetch<any>(`/api/club/members/${memberUuid}`);
      setSelectedDetail(detail);
      setDetailTab('subscriptions');
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/members', {
        method: 'POST',
        body: JSON.stringify({
          memberId: regForm.memberId,
          firstName: regForm.firstName,
          lastName: regForm.lastName,
          categoryId: regForm.categoryId,
          email: regForm.email || null,
          phone: regForm.phone || null,
          planId: regForm.planId || undefined,
          credentialUid: regForm.credentialUid || undefined,
          portalPassword: regForm.portalPassword || undefined,
        }),
      });
      setMsg({ type: 'success', text: `Registered ${regForm.memberId.toUpperCase()}.` });
      setRegOpen(false);
      setRegForm({
        memberId: '',
        firstName: '',
        lastName: '',
        categoryId: categories[0]?.id || '',
        email: '',
        phone: '',
        planId: '',
        credentialUid: '',
        portalPassword: '',
      });
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleStandingConfirm(reason: string) {
    if (!standingModal) return;
    try {
      await apiFetch(`/api/club/members/${standingModal.memberUuid}/standing`, {
        method: 'POST',
        body: JSON.stringify({ standing: standingModal.target, reason }),
      });
      setMsg({ type: 'success', text: `Standing updated to ${standingModal.target}.` });
      await openDetail(standingModal.memberUuid);
      setStandingModal(null);
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/members/categories', {
        method: 'POST',
        body: JSON.stringify({
          code: catForm.code,
          name: catForm.name,
          description: catForm.description || undefined,
          defaultCreditThresholdMinor: catForm.thresholdMajor
            ? Math.round(Number(catForm.thresholdMajor) * 100)
            : null,
        }),
      });
      setMsg({ type: 'success', text: `Category ${catForm.code.toUpperCase()} created.` });
      setCatForm({ code: '', name: '', description: '', thresholdMajor: '100000' });
      setCatDrawerOpen(false);
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const preview = await apiFetch<{ batch: any; rows: any[] }>('/api/club/members/import', {
        method: 'POST',
        body: fd,
      });
      setImportPreview(preview);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setUploading(false);
    }
  }

  async function handleCommitImport() {
    if (!importPreview) return;
    try {
      const res = await apiFetch<{ batch: any }>(
        `/api/club/members/import/${importPreview.batch.id}/commit`,
        { method: 'POST' }
      );
      setMsg({
        type: 'success',
        text: `Imported ${res.batch.importedCount} member(s).`,
      });
      setImportPreview(null);
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  return (
    <AppShell
      title="Members"
      headerAction={
        <div className="flex flex-wrap gap-2">
          {tab === 'categories' && (
            <button
              onClick={() => setCatDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add category
            </button>
          )}
          <button
            onClick={() => setRegOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Plus className="h-3.5 w-3.5" /> Add member
          </button>
        </div>
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'directory', label: 'Directory', count: members.length },
              { id: 'categories', label: 'Categories', count: categories.length },
              { id: 'import', label: 'Import' },
            ]}
          />

          {tab === 'directory' && (
            <Card noPadding>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
                <div className="relative min-w-[240px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-neutral-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search ID, name, or contact..."
                    className="h-9 w-full rounded-lg border border-neutral-200 bg-white pl-9 pr-3 text-xs text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {['', 'ACTIVE', 'SUSPENDED', 'INACTIVE'].map((st) => (
                    <button
                      key={st || 'ALL'}
                      type="button"
                      onClick={() => setStandingFilter(st)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                        standingFilter === st
                          ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                          : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {st ? st.charAt(0) + st.slice(1).toLowerCase() : 'All'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">ID &amp; category</th>
                      <th className="px-5 py-3">Standing</th>
                      <th className="px-5 py-3">Subscription</th>
                      <th className="px-5 py-3">Access</th>
                      <th className="px-5 py-3 text-right">Deferred</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {members.map((m) => (
                      <tr
                        key={m.id}
                        onClick={() => openDetail(m.id)}
                        className="cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <AvatarBadge name={m.fullName} size="md" />
                            <div>
                              <p className="font-medium text-neutral-950 dark:text-white">
                                {m.fullName}
                              </p>
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                {m.email || m.phone || '—'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100">
                            {m.memberId}
                          </span>
                          <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            {m.categoryName}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={m.standing} />
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={m.subscriptionStatus || 'NONE'} />
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={m.accessEligibility} />
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                          {m.outstandingHospitalityMinor > 0 ? (
                            <span className="font-semibold text-neutral-950 dark:text-white">
                              {formatNaira(m.outstandingHospitalityMinor)}
                            </span>
                          ) : (
                            <span className="text-neutral-400">₦0.00</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {members.length === 0 && (
                  <div className="p-6">
                    <EmptyState icon={<Users className="h-5 w-5" />} title="No members found" />
                  </div>
                )}
              </div>
            </Card>
          )}

          {tab === 'categories' && (
            <Card title="Membership categories" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Name</th>
                      <th className="px-5 py-3">Description</th>
                      <th className="px-5 py-3">Credit threshold</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {categories.map((c) => (
                      <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5 font-mono font-semibold text-neutral-950 dark:text-white">
                          {c.code}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-neutral-950 dark:text-white">
                          {c.name}
                        </td>
                        <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                          {c.description || '—'}
                        </td>
                        <td className="px-5 py-3.5 font-mono font-medium tabular-nums">
                          {c.defaultCreditThresholdMinor
                            ? formatNaira(c.defaultCreditThresholdMinor)
                            : 'Club default'}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'import' && (
            <div className="space-y-5">
              <Card title="Bulk import">
                <div className="mb-5 grid gap-3 sm:grid-cols-3">
                  {[
                    { step: '01', title: 'Download template', active: true },
                    { step: '02', title: 'Validate file', active: Boolean(importPreview) },
                    { step: '03', title: 'Commit rows', active: false },
                  ].map((s) => (
                    <div
                      key={s.step}
                      className={`rounded-lg border p-3.5 ${
                        s.active
                          ? 'border-neutral-900 bg-neutral-50 dark:border-neutral-200 dark:bg-neutral-900'
                          : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950'
                      }`}
                    >
                      <span className="font-mono text-[10px] font-semibold text-neutral-500">
                        STEP {s.step}
                      </span>
                      <p className="mt-1 text-xs font-medium text-neutral-950 dark:text-white">
                        {s.title}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      window.location.assign('/api/club/members/import/template?format=csv')
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV template
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.location.assign('/api/club/members/import/template?format=xlsx')
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" /> Excel template
                  </button>
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Validating...' : 'Upload CSV / XLSX'}
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {importPreview && (
                  <div className="mt-5 space-y-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                      <div className="flex flex-wrap gap-4">
                        <span>Total: {importPreview.batch.totalRows}</span>
                        <span className="font-semibold text-neutral-950 dark:text-white">
                          Valid: {importPreview.batch.validRows}
                        </span>
                        <span>Warnings: {importPreview.batch.warningRows}</span>
                        <span>Errors: {importPreview.batch.errorRows}</span>
                        <span>Duplicates: {importPreview.batch.duplicateRows}</span>
                      </div>
                      <button
                        disabled={importPreview.batch.validRows === 0}
                        onClick={handleCommitImport}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Commit{' '}
                        {importPreview.batch.validRows} row(s)
                      </button>
                    </div>

                    <div className="max-h-72 overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
                            <th className="px-4 py-2.5">Row</th>
                            <th className="px-4 py-2.5">ID</th>
                            <th className="px-4 py-2.5">Name</th>
                            <th className="px-4 py-2.5">Category</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                          {importPreview.rows.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-2.5 font-mono">{r.rowNumber}</td>
                              <td className="px-4 py-2.5 font-mono font-medium">
                                {r.parsedData.memberId || '—'}
                              </td>
                              <td className="px-4 py-2.5">
                                {r.parsedData.firstName} {r.parsedData.lastName}
                              </td>
                              <td className="px-4 py-2.5 font-mono">{r.parsedData.categoryCode}</td>
                              <td className="px-4 py-2.5">
                                <StatusBadge status={r.validationStatus} />
                              </td>
                              <td className="px-4 py-2.5 text-neutral-500">
                                {(r.messages || []).join('; ') || 'OK'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </Card>

              <Card title="Import history">
                <div className="space-y-2.5 text-xs">
                  {importBatches.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50"
                    >
                      <div>
                        <p className="font-medium text-neutral-950 dark:text-white">
                          {b.sourceFilename} ({b.fileFormat})
                        </p>
                        <p className="mt-0.5 text-neutral-500">
                          {b.importedCount} / {b.totalRows} imported ·{' '}
                          {b.errorRows + b.duplicateRows} skipped
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                  {importBatches.length === 0 && (
                    <p className="py-4 text-center text-xs text-neutral-500">No imports yet.</p>
                  )}
                </div>
              </Card>
            </div>
          )}

          <Drawer
            open={Boolean(selectedDetail)}
            onClose={() => setSelectedDetail(null)}
            title={
              selectedDetail
                ? `${selectedDetail.member.fullName} · ${selectedDetail.member.memberId}`
                : 'Member'
            }
            subtitle={
              selectedDetail
                ? `${selectedDetail.category?.name ?? ''} · Joined ${formatDateShort(selectedDetail.member.dateJoined)}`
                : undefined
            }
            size="xl"
          >
            {selectedDetail && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900">
                  <div className="flex items-center gap-3">
                    <AvatarBadge name={selectedDetail.member.fullName} size="lg" />
                    <div>
                      <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {selectedDetail.member.memberId}
                      </p>
                      <p className="text-base font-semibold text-neutral-950 dark:text-white">
                        {selectedDetail.member.fullName}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {selectedDetail.member.email || '—'} · {selectedDetail.member.phone || '—'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedDetail.member.standing !== 'SUSPENDED' && (
                      <button
                        onClick={() =>
                          setStandingModal({
                            memberUuid: selectedDetail.member.id,
                            target: 'SUSPENDED',
                          })
                        }
                        className="rounded-lg border border-neutral-950 bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950"
                      >
                        Suspend
                      </button>
                    )}
                    {selectedDetail.member.standing !== 'ACTIVE' && (
                      <button
                        onClick={() =>
                          setStandingModal({
                            memberUuid: selectedDetail.member.id,
                            target: 'ACTIVE',
                          })
                        }
                        className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                </div>

                <StateDimensionStrip
                  standing={selectedDetail.member.standing}
                  subscriptionStatus={selectedDetail.currentSubscription?.status}
                  accessEligibility={selectedDetail.accessState?.effectiveEligibility}
                  accessSyncState={selectedDetail.accessState?.syncState}
                  outstandingMinor={selectedDetail.outstandingBalances
                    ?.filter((b: any) => b.status !== 'SETTLED')
                    .reduce((s: number, b: any) => s + Number(b.remainingAmountMinor), 0)}
                />

                <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
                  <strong className="text-neutral-950 dark:text-white">Access basis:</strong>{' '}
                  {selectedDetail.accessState?.basisSummary || 'Pending'}
                </div>

                <SegmentedTabs
                  value={detailTab}
                  onChange={setDetailTab}
                  tabs={[
                    {
                      id: 'subscriptions',
                      label: 'Subscriptions',
                      count: selectedDetail.subscriptions.length,
                    },
                    {
                      id: 'history',
                      label: 'History',
                      count: selectedDetail.history.length,
                    },
                  ]}
                />

                {detailTab === 'subscriptions' && (
                  <div className="space-y-2.5">
                    {selectedDetail.subscriptions.map((s: any) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-lg border border-neutral-200 p-3.5 text-xs dark:border-neutral-800"
                      >
                        <div>
                          <span className="font-medium text-neutral-950 dark:text-white">
                            {s.planName}
                          </span>
                          <p className="mt-0.5 text-neutral-500">
                            {formatDateShort(s.startDate)} — {formatDateShort(s.expiryDate)}
                          </p>
                        </div>
                        <div className="space-y-1 text-right">
                          <StatusBadge status={s.status} />
                          <p className="font-mono font-semibold text-neutral-950 dark:text-white">
                            {formatNaira(s.feeSnapshotMinor)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {detailTab === 'history' && (
                  <div className="space-y-2.5">
                    {selectedDetail.history.map((h: any) => (
                      <div
                        key={h.id}
                        className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
                      >
                        <div className="flex justify-between">
                          <span className="font-mono font-medium text-neutral-950 dark:text-white">
                            {h.changeType}
                          </span>
                          <span className="text-neutral-400">{formatDateShort(h.createdAt)}</span>
                        </div>
                        {h.reason && <p className="mt-1 text-neutral-600 dark:text-neutral-400">{h.reason}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Drawer>

          <Drawer open={regOpen} onClose={() => setRegOpen(false)} title="Add member" size="lg">
            <form onSubmit={handleRegister} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Member ID *
                </label>
                <input
                  required
                  value={regForm.memberId}
                  onChange={(e) =>
                    setRegForm({ ...regForm, memberId: e.target.value.toUpperCase() })
                  }
                  placeholder="IGC-00150"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Category *
                </label>
                <select
                  required
                  value={regForm.categoryId}
                  onChange={(e) => setRegForm({ ...regForm, categoryId: e.target.value })}
                  className={inputCls}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  First name *
                </label>
                <input
                  required
                  value={regForm.firstName}
                  onChange={(e) => setRegForm({ ...regForm, firstName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Last name *
                </label>
                <input
                  required
                  value={regForm.lastName}
                  onChange={(e) => setRegForm({ ...regForm, lastName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Email
                </label>
                <input
                  type="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Phone
                </label>
                <input
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Initial plan
                </label>
                <select
                  value={regForm.planId}
                  onChange={(e) => setRegForm({ ...regForm, planId: e.target.value })}
                  className={inputCls}
                >
                  <option value="">None</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatNaira(p.feeMinor)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Credential UID
                </label>
                <input
                  value={regForm.credentialUid}
                  onChange={(e) => setRegForm({ ...regForm, credentialUid: e.target.value })}
                  placeholder="RFID-IGC-0150"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Portal password (optional)
                </label>
                <input
                  type="password"
                  value={regForm.portalPassword}
                  onChange={(e) => setRegForm({ ...regForm, portalPassword: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setRegOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                >
                  Save member
                </button>
              </div>
            </form>
          </Drawer>

          <Drawer
            open={catDrawerOpen}
            onClose={() => setCatDrawerOpen(false)}
            title="Add category"
            size="md"
          >
            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Code *
                </label>
                <input
                  required
                  value={catForm.code}
                  onChange={(e) => setCatForm({ ...catForm, code: e.target.value.toUpperCase() })}
                  placeholder="JUNIOR"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Name *
                </label>
                <input
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="Junior Golf Member"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Description
                </label>
                <input
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Credit limit (NGN)
                </label>
                <input
                  type="number"
                  value={catForm.thresholdMajor}
                  onChange={(e) => setCatForm({ ...catForm, thresholdMajor: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCatDrawerOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Create
                </button>
              </div>
            </form>
          </Drawer>

          <ConfirmModal
            open={Boolean(standingModal)}
            title={`Set standing to ${standingModal?.target}?`}
            description="Access eligibility updates immediately."
            danger={standingModal?.target === 'SUSPENDED'}
            reasonRequired
            onCancel={() => setStandingModal(null)}
            onConfirm={handleStandingConfirm}
          />
        </div>
      )}
    </AppShell>
  );
}
