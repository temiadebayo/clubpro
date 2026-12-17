import { cookies } from 'next/headers';
import { eq, and, isNull } from 'drizzle-orm';
import { ensureDbReady, withSystemContext } from '@/db';
import {
  sessions,
  users,
  tenants,
  tenantConfigs,
  supportSessions,
  type ModuleKey,
  type TenantLifecycleStatus,
  type CustomPermissions,
  type UserRole,
  type UserScope,
} from '@/db/schema';
import { hashToken } from './crypto';
import { AppError } from './errors';
import { hasPermission, type Permission } from './permissions';

export const SESSION_COOKIE_NAME = 'clubpro_session';

export interface AuthContext {
  sessionId: string;
  user: {
    id: string;
    scope: UserScope;
    tenantId: string | null;
    memberUuid: string | null;
    email: string;
    fullName: string;
    role: UserRole;
    customPermissions: CustomPermissions;
    mfaEnabled: boolean;
  };
  tenant: {
    id: string;
    slug: string;
    shortCode: string;
    displayName: string;
    legalName: string;
    lifecycleStatus: TenantLifecycleStatus;
    enabledModules: ModuleKey[];
    timezone: string;
    currency: string;
    locale: string;
    maxMembers: number;
    maxStaff: number;
  } | null;
  tenantConfig: typeof tenantConfigs.$inferSelect | null;
  supportSession: {
    id: string;
    platformUserId: string;
    purpose: string;
    ticketRef: string;
    expiresAt: Date;
  } | null;
}

export async function resolveAuthFromToken(rawToken: string | undefined | null): Promise<AuthContext | null> {
  if (!rawToken) return null;
  await ensureDbReady();
  const tokenHash = hashToken(rawToken);

  return withSystemContext(async (tx) => {
    const [sess] = await tx
      .select()
      .from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)))
      .limit(1);

    if (!sess) return null;
    const now = new Date();
    if (sess.expiresAt <= now) {
      return null;
    }

    const [user] = await tx.select().from(users).where(eq(users.id, sess.userId)).limit(1);
    if (!user || !user.isActive) return null;

    let tenantRow: typeof tenants.$inferSelect | null = null;
    let configRow: typeof tenantConfigs.$inferSelect | null = null;

    const effectiveTenantId = sess.tenantId ?? user.tenantId;
    if (effectiveTenantId) {
      const [t] = await tx.select().from(tenants).where(eq(tenants.id, effectiveTenantId)).limit(1);
      if (!t) return null;
      tenantRow = t;
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, t.id))
        .limit(1);
      configRow = cfg ?? null;

      // Enforce idle session timeout configured for the tenant
      const idleMinutes = configRow?.sessionPolicy?.idleTimeoutMinutes ?? 480;
      const idleCutoff = new Date(sess.lastActiveAt.getTime() + idleMinutes * 60_000);
      if (now > idleCutoff) {
        await tx.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, sess.id));
        return null;
      }
    }

    let supportSess: AuthContext['supportSession'] = null;
    if (sess.supportSessionId) {
      const [ss] = await tx
        .select()
        .from(supportSessions)
        .where(eq(supportSessions.id, sess.supportSessionId))
        .limit(1);
      if (!ss || ss.status !== 'ACTIVE' || ss.expiresAt <= now) {
        if (ss && ss.status === 'ACTIVE' && ss.expiresAt <= now) {
          await tx
            .update(supportSessions)
            .set({ status: 'EXPIRED', endedAt: now })
            .where(eq(supportSessions.id, ss.id));
        }
        return null;
      }
      supportSess = {
        id: ss.id,
        platformUserId: ss.platformUserId,
        purpose: ss.purpose,
        ticketRef: ss.ticketRef,
        expiresAt: ss.expiresAt,
      };
    }

    // Touch lastActiveAt
    await tx.update(sessions).set({ lastActiveAt: now }).where(eq(sessions.id, sess.id));

    return {
      sessionId: sess.id,
      user: {
        id: user.id,
        scope: user.scope,
        tenantId: effectiveTenantId ?? null,
        memberUuid: user.memberUuid ?? null,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        customPermissions: user.customPermissions ?? { grant: [], revoke: [] },
        mfaEnabled: user.mfaEnabled,
      },
      tenant: tenantRow
        ? {
            id: tenantRow.id,
            slug: tenantRow.slug,
            shortCode: tenantRow.shortCode,
            displayName: tenantRow.displayName,
            legalName: tenantRow.legalName,
            lifecycleStatus: tenantRow.lifecycleStatus,
            enabledModules: tenantRow.enabledModules,
            timezone: tenantRow.timezone,
            currency: tenantRow.currency,
            locale: tenantRow.locale,
            maxMembers: tenantRow.maxMembers,
            maxStaff: tenantRow.maxStaff,
          }
        : null,
      tenantConfig: configRow,
      supportSession: supportSess,
    };
  });
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return resolveAuthFromToken(rawToken);
}

export interface RequireAuthOptions {
  scope?: UserScope;
  permission?: Permission;
  module?: ModuleKey;
  allowReadOnlyTenant?: boolean;
}

export function validateAuthContext(ctx: AuthContext | null, opts: RequireAuthOptions = {}): AuthContext {
  if (!ctx) {
    throw new AppError('UNAUTHORIZED', 'Authentication is required', 401);
  }

  if (opts.scope === 'PLATFORM') {
    if (ctx.user.scope !== 'PLATFORM' || ctx.supportSession) {
      throw new AppError('FORBIDDEN', 'Platform operator scope is required', 403);
    }
  }

  if (opts.scope === 'TENANT') {
    if (!ctx.tenant) {
      throw new AppError('FORBIDDEN', 'Active tenant context is required', 403);
    }
    const status = ctx.tenant.lifecycleStatus;
    if (status === 'SUSPENDED' || status === 'ARCHIVED') {
      throw new AppError(
        'TENANT_SUSPENDED',
        `Tenant account is currently ${status.toLowerCase()}. Contact Club Pro billing/support.`,
        403
      );
    }
    if ((status === 'RESTRICTED' || status === 'OFFBOARDING') && !opts.allowReadOnlyTenant) {
      throw new AppError(
        'TENANT_RESTRICTED',
        `Tenant account is in ${status.toLowerCase()} state; operational writes are restricted.`,
        403
      );
    }
    if (opts.module && !ctx.tenant.enabledModules.includes(opts.module)) {
      throw new AppError(
        'MODULE_NOT_ENTITLED',
        `The "${opts.module}" module is not enabled for ${ctx.tenant.displayName}'s current plan.`,
        403
      );
    }
  }

  if (opts.permission) {
    // During an audited support session, platform support inherits controlled CLUB_ADMIN inspection/support capability
    const subject = ctx.supportSession
      ? {
          scope: 'TENANT' as const,
          role: 'CLUB_ADMIN' as const,
          customPermissions: { grant: [], revoke: [] },
        }
      : {
          scope: ctx.user.scope,
          role: ctx.user.role,
          customPermissions: ctx.user.customPermissions,
        };

    if (!hasPermission(subject, opts.permission)) {
      throw new AppError(
        'FORBIDDEN',
        `Insufficient permissions: requires "${opts.permission}"`,
        403
      );
    }
  }

  return ctx;
}

export async function requireAuth(opts: RequireAuthOptions = {}): Promise<AuthContext> {
  const ctx = await getAuthContext();
  return validateAuthContext(ctx, opts);
}

export function actorFromAuth(ctx: AuthContext) {
  return {
    userId: ctx.user.id,
    name: ctx.user.fullName,
    role: ctx.user.role,
    supportSessionId: ctx.supportSession?.id ?? null,
  };
}
