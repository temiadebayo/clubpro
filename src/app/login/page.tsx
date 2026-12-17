'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AlertBanner, SegmentedTabs, apiFetch } from '@/components/ui';

type PersonaGroup = 'ikeja_staff' | 'member_portal' | 'platform_ops' | 'vicc';

type DemoCred = {
  group: PersonaGroup;
  label: string;
  email: string;
  tenantSlug?: string;
  tag: string;
};

const DEMO_CREDENTIALS: DemoCred[] = [
  {
    group: 'ikeja_staff',
    label: 'General Manager',
    email: 'gm@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Admin',
  },
  {
    group: 'ikeja_staff',
    label: 'Membership Admin',
    email: 'membership@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Membership',
  },
  {
    group: 'ikeja_staff',
    label: 'Finance Officer',
    email: 'finance@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Finance',
  },
  {
    group: 'ikeja_staff',
    label: 'Access Admin',
    email: 'access@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Access',
  },
  {
    group: 'ikeja_staff',
    label: 'Bar Admin',
    email: 'baradmin@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Hospitality',
  },
  {
    group: 'ikeja_staff',
    label: 'Waiter',
    email: 'waiter@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Waiter',
  },
  {
    group: 'ikeja_staff',
    label: 'Barman',
    email: 'barman@ikejagolf.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'Barman',
  },
  {
    group: 'member_portal',
    label: 'Chief Adewale Balogun',
    email: 'adewale.balogun@example.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'IGC-00101',
  },
  {
    group: 'member_portal',
    label: 'Ngozi Eze',
    email: 'ngozi.eze@example.ng',
    tenantSlug: 'ikeja-golf-club',
    tag: 'IGC-00102',
  },
  {
    group: 'platform_ops',
    label: 'Platform Admin',
    email: 'ops@clubpro.ng',
    tag: 'Ops',
  },
  {
    group: 'platform_ops',
    label: 'SaaS Billing',
    email: 'billing@clubpro.ng',
    tag: 'Billing',
  },
  {
    group: 'vicc',
    label: 'VICC Club Admin',
    email: 'admin@vicc.ng',
    tenantSlug: 'vi-country-club',
    tag: 'VICC',
  },
  {
    group: 'vicc',
    label: 'Chidi Nwachukwu',
    email: 'chidi.nwachukwu@example.ng',
    tenantSlug: 'vi-country-club',
    tag: 'MEM-001',
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [personaTab, setPersonaTab] = useState<PersonaGroup>('ikeja_staff');
  const [email, setEmail] = useState('gm@ikejagolf.ng');
  const [password, setPassword] = useState('ClubPro2026!');
  const [tenantSlug, setTenantSlug] = useState('ikeja-golf-club');
  const [totpCode, setTotpCode] = useState('');
  const [needsMfa, setNeedsMfa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverMsg, setRecoverMsg] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ redirectTo: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          tenantSlug: tenantSlug.trim() || undefined,
          totpCode: totpCode.trim() || undefined,
        }),
      });
      router.push(res.redirectTo || '/club');
    } catch (err) {
      const e2 = err as Error & { code?: string };
      if (e2.code === 'MFA_REQUIRED') {
        setNeedsMfa(true);
      }
      setError(e2.message);
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(cred: DemoCred) {
    setEmail(cred.email);
    setPassword('ClubPro2026!');
    setTenantSlug(cred.tenantSlug || '');
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ redirectTo: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: cred.email,
          password: 'ClubPro2026!',
          tenantSlug: cred.tenantSlug || undefined,
        }),
      });
      router.push(res.redirectTo || '/club');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRecover(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch<{ message: string; devPreviewToken?: string }>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ email: recoverEmail, tenantSlug: tenantSlug || undefined }),
    });
    setRecoverMsg(res.message);
    setDevResetToken(res.devPreviewToken ?? null);
  }

  async function handleCompleteReset(e: React.FormEvent) {
    e.preventDefault();
    if (!devResetToken) return;
    await apiFetch('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ token: devResetToken, newPassword }),
    });
    setRecoverMsg('Password updated. You can now sign in.');
    setDevResetToken(null);
    setNewPassword('');
  }

  const visibleCreds = DEMO_CREDENTIALS.filter((c) => c.group === personaTab);

  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-950 dark:bg-[#0A0A0A] dark:text-neutral-50">
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo size="sm" surface="auto" />
            <span className="text-sm font-semibold tracking-tight">Club Pro</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-6 py-12 space-y-8">
        <div className="space-y-3">
          <BrandLogo size="lg" surface="auto" />
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-neutral-950 dark:text-white">
              Sign in
            </h1>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Enter your account details or choose a workspace persona below.
            </p>
          </div>
        </div>

        {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-[#141414] dark:text-white dark:focus:border-neutral-300"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-[#141414] dark:text-white dark:focus:border-neutral-300"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Club slug{' '}
              <span className="font-normal text-neutral-400">(optional for platform)</span>
            </label>
            <input
              type="text"
              value={tenantSlug}
              onChange={(e) => setTenantSlug(e.target.value)}
              placeholder="ikeja-golf-club"
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 font-mono text-xs text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-[#141414] dark:text-white dark:focus:border-neutral-300"
            />
          </div>

          {needsMfa && (
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Authenticator code
              </label>
              <input
                type="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 font-mono text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-[#141414] dark:text-white dark:focus:border-neutral-300"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-lg bg-neutral-950 text-xs font-medium text-white transition hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => setRecoverOpen(!recoverOpen)}
            className="font-medium text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
          >
            Reset password
          </button>
        </div>

        {recoverOpen && (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3 dark:border-neutral-800 dark:bg-[#141414]">
            {recoverMsg && <AlertBanner type="info" message={recoverMsg} />}
            <form onSubmit={handleRecover} className="flex gap-2">
              <input
                type="email"
                required
                value={recoverEmail}
                onChange={(e) => setRecoverEmail(e.target.value)}
                placeholder="Account email"
                className="h-9 flex-1 rounded-lg border border-neutral-200 bg-white px-3 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
              >
                Send
              </button>
            </form>
            {devResetToken && (
              <form
                onSubmit={handleCompleteReset}
                className="space-y-2.5 border-t border-neutral-200 pt-3 dark:border-neutral-800"
              >
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-3.5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Update password
                </button>
              </form>
            )}
          </div>
        )}

        {/* Compact Demo Switcher */}
        <div className="space-y-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Demo accounts
            </span>
            <span className="font-mono text-[11px] text-neutral-400">ClubPro2026!</span>
          </div>

          <SegmentedTabs<PersonaGroup>
            value={personaTab}
            onChange={setPersonaTab}
            tabs={[
              { id: 'ikeja_staff', label: 'Staff', count: 7 },
              { id: 'member_portal', label: 'Member', count: 2 },
              { id: 'platform_ops', label: 'Ops', count: 2 },
              { id: 'vicc', label: 'VICC', count: 2 },
            ]}
          />

          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141414]">
            {visibleCreds.map((cred) => (
              <button
                key={`${cred.email}-${cred.tenantSlug ?? 'platform'}`}
                type="button"
                disabled={loading}
                onClick={() => quickLogin(cred)}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-neutral-50 disabled:opacity-40 dark:hover:bg-neutral-900"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-neutral-950 dark:text-white">
                    {cred.label}
                  </p>
                  <p className="truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    {cred.email}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-[10px] text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    {cred.tag}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-neutral-400" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
