'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  AvatarBadge,
  Card,
  Drawer,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
} from '@/components/ui';

const TENANT_ROLES = [
  'CLUB_ADMIN',
  'MEMBERSHIP_ADMIN',
  'FINANCE_OFFICER',
  'ACCESS_ADMIN',
  'BAR_ADMIN',
  'WAITER',
  'BARMAN',
];

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubStaffPage() {
  const [staff, setStaff] = useState<any[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'WAITER',
  });
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadStaff = useCallback(async () => {
    try {
      const res = await apiFetch<{ staff: any[] }>('/api/club/staff');
      setStaff(res.staff);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/staff', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setMsg({ type: 'success', text: `Created account for ${form.email}.` });
      setForm({ fullName: '', email: '', phone: '', password: '', role: 'WAITER' });
      setDrawerOpen(false);
      await loadStaff();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleToggleActive(u: any) {
    try {
      await apiFetch(`/api/club/staff/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: !u.isActive,
          reason: u.isActive ? 'Deactivated by Club Admin' : 'Reactivated by Club Admin',
        }),
      });
      await loadStaff();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  return (
    <AppShell
      title="Staff"
      headerAction={
        <button
          onClick={() => setDrawerOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
        >
          <Plus className="h-3.5 w-3.5" /> Add staff
        </button>
      }
    >
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          <Card title={`Directory (${staff.length})`} noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                    <th className="px-5 py-3">User</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Last login</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {staff.map((u) => (
                    <tr key={u.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <AvatarBadge name={u.fullName} size="sm" />
                          <span className="font-medium text-neutral-950 dark:text-white">
                            {u.fullName}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-neutral-600 dark:text-neutral-400">
                        {u.email}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                          {u.role.replace(/_/g, ' ').toLowerCase()}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                        {formatDateTimeShort(u.lastLoginAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => handleToggleActive(u)}
                          className="rounded-lg border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Add staff"
            size="md"
          >
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Full name *
                </label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Role *
                </label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className={inputCls}
                >
                  {TENANT_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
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
        </div>
      )}
    </AppShell>
  );
}
