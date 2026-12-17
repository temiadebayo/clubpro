'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  KeyRound,
  Wine,
  ClipboardList,
  Receipt,
  Settings,
  BarChart3,
  FileSearch,
  UserCheck,
  LogOut,
  Building2,
  LifeBuoy,
  Menu,
  X,
  Bell,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';
import { AvatarBadge, StatusBadge, apiFetch } from './ui';

export interface ClientAuthState {
  authenticated: boolean;
  user: {
    id: string;
    scope: 'PLATFORM' | 'TENANT';
    tenantId: string | null;
    memberUuid: string | null;
    email: string;
    fullName: string;
    role: string;
  } | null;
  tenant: {
    id: string;
    slug: string;
    shortCode: string;
    displayName: string;
    legalName: string;
    lifecycleStatus: string;
    enabledModules: string[];
    timezone: string;
    currency: string;
  } | null;
  tenantConfig?: {
    branding?: {
      logoText?: string;
      primaryColor?: string;
      accentColor?: string;
      address?: string;
    };
  } | null;
  supportSession: {
    id: string;
    purpose: string;
    ticketRef: string;
    expiresAt: string;
  } | null;
  effectivePermissions?: string[];
}

type NavItem = {
  href: string;
  label: string;
  section: string;
  icon: React.ComponentType<{ className?: string }>;
  module?: string;
  permission?: string;
};

const CLUB_NAV: NavItem[] = [
  { href: '/club', label: 'Overview', section: 'General', icon: LayoutDashboard },
  {
    href: '/club/members',
    label: 'Members',
    section: 'Directory',
    icon: Users,
    module: 'membership',
    permission: 'members:read',
  },
  {
    href: '/club/subscriptions',
    label: 'Subscriptions',
    section: 'Directory',
    icon: CreditCard,
    module: 'subscriptions',
    permission: 'subscriptions:read',
  },
  {
    href: '/club/access',
    label: 'Access',
    section: 'Directory',
    icon: KeyRound,
    module: 'access_control',
    permission: 'access:read',
  },
  {
    href: '/club/finance',
    label: 'Finance',
    section: 'Finance',
    icon: Receipt,
    module: 'payments',
    permission: 'payments:read',
  },
  {
    href: '/club/reports',
    label: 'Reports',
    section: 'Finance',
    icon: BarChart3,
    module: 'reporting',
    permission: 'reports:read',
  },
  {
    href: '/club/hospitality',
    label: 'Hospitality',
    section: 'Hospitality',
    icon: Wine,
    module: 'hospitality',
    permission: 'hospitality:catalogue',
  },
  {
    href: '/club/waiter',
    label: 'Waiter',
    section: 'Hospitality',
    icon: ClipboardList,
    module: 'hospitality',
    permission: 'hospitality:order',
  },
  {
    href: '/club/barman',
    label: 'Barman',
    section: 'Hospitality',
    icon: Wine,
    module: 'hospitality',
    permission: 'hospitality:issue',
  },
  {
    href: '/club/staff',
    label: 'Staff',
    section: 'Administration',
    icon: UserCheck,
    permission: 'staff:manage',
  },
  {
    href: '/club/audit',
    label: 'Audit',
    section: 'Administration',
    icon: FileSearch,
    permission: 'audit:read',
  },
  {
    href: '/club/settings',
    label: 'Settings',
    section: 'Administration',
    icon: Settings,
    permission: 'settings:manage',
  },
];

const PORTAL_NAV: NavItem[] = [
  { href: '/portal', label: 'Overview', section: 'Portal', icon: LayoutDashboard },
  {
    href: '/portal/subscription',
    label: 'Subscription',
    section: 'Portal',
    icon: CreditCard,
  },
  {
    href: '/portal/payments',
    label: 'Payments',
    section: 'Portal',
    icon: Receipt,
  },
  {
    href: '/portal/tabs',
    label: 'Tabs',
    section: 'Portal',
    icon: Wine,
    module: 'hospitality',
  },
  { href: '/portal/notifications', label: 'Notifications', section: 'Account', icon: Bell },
  { href: '/portal/profile', label: 'Profile', section: 'Account', icon: Users },
];

const OPS_NAV: NavItem[] = [
  { href: '/ops', label: 'Control plane', section: 'Platform', icon: Building2 },
];

export function AppShell({
  title,
  subtitle,
  headerAction,
  children,
}: {
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  children: (auth: ClientAuthState) => React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [auth, setAuth] = useState<ClientAuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<ClientAuthState>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        if (!res.authenticated || !res.user) {
          router.replace('/login');
          return;
        }
        setAuth(res);
      })
      .catch(() => {
        if (active) router.replace('/login');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  async function handleEndSupport() {
    if (!auth?.supportSession) return;
    await apiFetch(`/api/ops/support-sessions/${auth.supportSession.id}/end`, { method: 'POST' });
    router.replace('/login');
  }

  if (loading || !auth || !auth.user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white dark:bg-[#0A0A0A]">
        <div className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-5 py-3.5 text-xs font-medium text-neutral-600 shadow-card dark:border-neutral-800 dark:bg-[#141414] dark:text-neutral-400">
          <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-900 border-t-transparent dark:border-white dark:border-t-transparent" />
          <span>Loading...</span>
        </div>
      </div>
    );
  }

  const perms = new Set(auth.effectivePermissions ?? []);
  const enabledModules = new Set(auth.tenant?.enabledModules ?? []);
  const isPlatform = auth.user.scope === 'PLATFORM' && !auth.supportSession;
  const isMemberPortal = auth.user.role === 'MEMBER' && !auth.supportSession;

  let navItems: NavItem[] = [];
  if (isPlatform) {
    navItems = OPS_NAV;
  } else if (isMemberPortal) {
    navItems = PORTAL_NAV.filter((item) => !item.module || enabledModules.has(item.module));
  } else {
    navItems = CLUB_NAV.filter((item) => {
      if (item.module && !enabledModules.has(item.module)) return false;
      if (item.permission && !perms.has(item.permission)) return false;
      return true;
    });
  }

  const sections = Array.from(new Set(navItems.map((n) => n.section)));

  const portalBottomTabs: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { href: '/portal', label: 'Home', icon: LayoutDashboard },
    { href: '/portal/subscription', label: 'Renew', icon: CreditCard },
    enabledModules.has('hospitality')
      ? { href: '/portal/tabs', label: 'Tabs', icon: Wine }
      : { href: '/portal/payments', label: 'Payments', icon: Receipt },
    { href: '/portal/notifications', label: 'Notices', icon: Bell },
    { href: '/portal/profile', label: 'Profile', icon: Users },
  ];

  const isRouteActive = (href: string) =>
    href === '/club' || href === '/portal' || href === '/ops'
      ? pathname === href
      : pathname.startsWith(href);

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-neutral-200 bg-[#FAFAFA] text-neutral-900 dark:border-neutral-800 dark:bg-[#111111] dark:text-neutral-100">
      <div className="flex h-14 items-center gap-3 border-b border-neutral-200 px-5 dark:border-neutral-800">
        <BrandLogo size="sm" surface="badge" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold tracking-tight text-neutral-950 dark:text-white">
            {isPlatform ? 'Club Pro Ops' : auth.tenant?.displayName}
          </p>
          <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            {isPlatform ? 'Platform' : auth.tenant?.slug}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {sections.map((sectionName) => (
          <div key={sectionName}>
            <p className="px-2.5 pb-1.5 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
              {sectionName}
            </p>
            <div className="space-y-0.5">
              {navItems
                .filter((item) => item.section === sectionName)
                .map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === '/club' || item.href === '/portal' || item.href === '/ops'
                      ? pathname === item.href
                      : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileNavOpen(false)}
                      className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition ${
                        active
                          ? 'bg-neutral-950 font-medium text-white dark:bg-white dark:text-neutral-950'
                          : 'font-normal text-neutral-600 hover:bg-neutral-200/60 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active
                            ? 'text-white dark:text-neutral-950'
                            : 'text-neutral-400 group-hover:text-neutral-700 dark:text-neutral-500 dark:group-hover:text-neutral-200'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-neutral-200 p-3 dark:border-neutral-800">
        <div className="flex items-center justify-between gap-2 rounded-lg p-1.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <AvatarBadge name={auth.user.fullName} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-neutral-950 dark:text-white">
                {auth.user.fullName}
              </p>
              <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                {auth.user.role.replace(/_/g, ' ').toLowerCase()}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-200/70 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-white text-neutral-950 dark:bg-[#0A0A0A] dark:text-neutral-50">
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[240px]">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[240px] shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[240px]">
        {auth.supportSession && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-neutral-950 px-6 py-2 text-xs text-white dark:bg-white dark:text-neutral-950">
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-3.5 w-3.5 shrink-0" />
              <span>
                Support session · {auth.tenant?.displayName} ·{' '}
                <span className="font-mono">{auth.supportSession.ticketRef}</span>
              </span>
            </div>
            <button
              onClick={handleEndSupport}
              className="rounded-md border border-white/30 px-2.5 py-1 text-[11px] font-medium hover:bg-white/10 dark:border-neutral-300 dark:hover:bg-neutral-100"
            >
              End session
            </button>
          </div>
        )}

        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-neutral-200 bg-white/90 px-4 backdrop-blur-md dark:border-neutral-800 dark:bg-[#0A0A0A]/90 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {isPlatform ? 'Club Pro' : auth.tenant?.displayName}
              </span>
              {auth.tenant && <StatusBadge status={auth.tenant.lifecycleStatus} />}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {auth.tenant && (
              <span className="hidden font-mono text-[11px] text-neutral-500 dark:text-neutral-400 sm:inline">
                {auth.tenant.currency}
              </span>
            )}
            <ThemeToggle />
            <button
              onClick={handleLogout}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 hover:text-neutral-950 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 py-5 pb-24 sm:px-6 lg:space-y-6 lg:px-8 lg:py-7 lg:pb-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-neutral-950 dark:text-white">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{subtitle}</p>
              )}
            </div>
            {headerAction && (
              <div className="flex flex-wrap items-center gap-2">{headerAction}</div>
            )}
          </div>

          {children(auth)}
        </main>

        <footer className="no-print hidden border-t border-neutral-200 px-6 py-3.5 text-center text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-500 lg:block">
          Club Pro · Movo Labs &amp; Afrizz International
        </footer>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar */}
      {!isPlatform && (
        <nav
          aria-label="Mobile navigation"
          className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 backdrop-blur-md dark:border-neutral-800 dark:bg-[#0A0A0A]/95 lg:hidden"
        >
          {isMemberPortal ? (
            <div className="grid grid-cols-5">
              {portalBottomTabs.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-medium transition ${
                      active
                        ? 'text-neutral-950 dark:text-white'
                        : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                    }`}
                  >
                    {active && (
                      <span className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-neutral-950 dark:bg-white" />
                    )}
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-5">
              {navItems.slice(0, 4).map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-medium transition ${
                      active
                        ? 'text-neutral-950 dark:text-white'
                        : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                    }`}
                  >
                    {active && (
                      <span className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-neutral-950 dark:bg-white" />
                    )}
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
              >
                <Menu className="h-4 w-4 shrink-0" />
                <span className="truncate">More</span>
              </button>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}
