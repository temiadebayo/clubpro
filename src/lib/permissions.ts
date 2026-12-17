import type { ModuleKey } from '@/db/schema/platform';
import type { UserRole, CustomPermissions, UserScope } from '@/db/schema/iam';

export type Permission =
  | 'platform:tenants'
  | 'platform:billing'
  | 'platform:support'
  | 'platform:ops'
  | 'staff:manage'
  | 'members:read'
  | 'members:write'
  | 'members:import'
  | 'subscriptions:read'
  | 'subscriptions:write'
  | 'subscriptions:waive'
  | 'payments:read'
  | 'payments:record'
  | 'payments:verify'
  | 'payments:refund'
  | 'access:read'
  | 'access:sync'
  | 'access:override'
  | 'hospitality:catalogue'
  | 'hospitality:order'
  | 'hospitality:issue'
  | 'hospitality:bill'
  | 'hospitality:defer_request'
  | 'hospitality:defer_approve'
  | 'hospitality:credit_exception'
  | 'hospitality:eod'
  | 'hospitality:reports'
  | 'reports:read'
  | 'reports:export'
  | 'audit:read'
  | 'settings:manage'
  | 'notifications:manage'
  | 'portal:self';

export const PLATFORM_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'platform:tenants',
  'platform:billing',
  'platform:support',
  'platform:ops',
]);

export const PLATFORM_ROLES: ReadonlySet<UserRole> = new Set<UserRole>([
  'PLATFORM_ADMIN',
  'PLATFORM_BILLING',
  'PLATFORM_SUPPORT',
]);

export const TENANT_ROLES: ReadonlySet<UserRole> = new Set<UserRole>([
  'CLUB_ADMIN',
  'MEMBERSHIP_ADMIN',
  'FINANCE_OFFICER',
  'ACCESS_ADMIN',
  'BAR_ADMIN',
  'WAITER',
  'BARMAN',
  'MEMBER',
]);

export const ALL_MODULES: ModuleKey[] = [
  'membership',
  'subscriptions',
  'payments',
  'access_control',
  'hospitality',
  'member_portal',
  'notifications',
  'reporting',
];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  PLATFORM_ADMIN: ['platform:tenants', 'platform:billing', 'platform:support', 'platform:ops'],
  PLATFORM_BILLING: ['platform:billing', 'platform:ops'],
  PLATFORM_SUPPORT: ['platform:support', 'platform:ops'],
  CLUB_ADMIN: [
    'staff:manage',
    'members:read',
    'members:write',
    'members:import',
    'subscriptions:read',
    'subscriptions:write',
    'subscriptions:waive',
    'payments:read',
    'payments:record',
    'payments:verify',
    'payments:refund',
    'access:read',
    'access:sync',
    'access:override',
    'hospitality:catalogue',
    'hospitality:order',
    'hospitality:issue',
    'hospitality:bill',
    'hospitality:defer_request',
    'hospitality:defer_approve',
    'hospitality:credit_exception',
    'hospitality:eod',
    'hospitality:reports',
    'reports:read',
    'reports:export',
    'audit:read',
    'settings:manage',
    'notifications:manage',
  ],
  MEMBERSHIP_ADMIN: [
    'members:read',
    'members:write',
    'members:import',
    'subscriptions:read',
    'subscriptions:write',
    'subscriptions:waive',
    'payments:read',
    'payments:record',
    'access:read',
    'reports:read',
    'reports:export',
    'notifications:manage',
    'audit:read',
  ],
  FINANCE_OFFICER: [
    'members:read',
    'subscriptions:read',
    'payments:read',
    'payments:record',
    'payments:verify',
    'payments:refund',
    'hospitality:defer_approve',
    'hospitality:credit_exception',
    'hospitality:eod',
    'hospitality:reports',
    'reports:read',
    'reports:export',
    'audit:read',
  ],
  ACCESS_ADMIN: ['members:read', 'subscriptions:read', 'access:read', 'access:sync', 'access:override', 'reports:read', 'audit:read'],
  BAR_ADMIN: [
    'members:read',
    'hospitality:catalogue',
    'hospitality:order',
    'hospitality:issue',
    'hospitality:bill',
    'hospitality:defer_request',
    'hospitality:defer_approve',
    'hospitality:credit_exception',
    'hospitality:eod',
    'hospitality:reports',
    'payments:read',
    'payments:record',
    'reports:read',
    'reports:export',
    'audit:read',
  ],
  WAITER: ['members:read', 'hospitality:order', 'hospitality:defer_request', 'payments:record', 'payments:read'],
  BARMAN: ['members:read', 'hospitality:order', 'hospitality:issue', 'hospitality:bill', 'hospitality:eod', 'payments:read'],
  MEMBER: ['portal:self'],
};

export interface PermissionSubject {
  scope: UserScope;
  role: UserRole;
  customPermissions?: CustomPermissions | null;
}

export function getEffectivePermissions(subject: PermissionSubject): Set<Permission> {
  const base = new Set<Permission>(ROLE_PERMISSIONS[subject.role] ?? []);
  const grants = subject.customPermissions?.grant ?? [];
  const revokes = subject.customPermissions?.revoke ?? [];

  for (const g of grants) {
    const p = g as Permission;
    if (subject.scope === 'TENANT' && PLATFORM_PERMISSIONS.has(p)) {
      continue;
    }
    base.add(p);
  }
  for (const r of revokes) {
    base.delete(r as Permission);
  }
  if (subject.scope === 'TENANT') {
    for (const pp of PLATFORM_PERMISSIONS) {
      base.delete(pp);
    }
  }
  return base;
}

export function hasPermission(subject: PermissionSubject, perm: Permission): boolean {
  if (subject.scope === 'TENANT' && PLATFORM_PERMISSIONS.has(perm)) {
    return false;
  }
  return getEffectivePermissions(subject).has(perm);
}

export function assertAssignableByTenantAdmin(role: UserRole, customPermissions?: CustomPermissions | null): void {
  if (PLATFORM_ROLES.has(role) || !TENANT_ROLES.has(role)) {
    throw new Error(`IAM-008 violation: Tenant administrators cannot assign platform role "${role}"`);
  }
  const grants = customPermissions?.grant ?? [];
  for (const g of grants) {
    if (PLATFORM_PERMISSIONS.has(g as Permission) || g.startsWith('platform:')) {
      throw new Error(`IAM-008 violation: Tenant administrators cannot grant platform permission "${g}"`);
    }
  }
}
