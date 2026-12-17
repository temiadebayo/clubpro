import { and, eq, asc } from 'drizzle-orm';
import { type DbClientHandle, withSystemContext } from '@/db';
import {
  users,
  sessions,
  passwordResetTokens,
  tenants,
  tenantConfigs,
  type UserRole,
  type CustomPermissions,
} from '@/db/schema';
import {
  generateOpaqueToken,
  generateTotpSecret,
  hashPassword,
  hashToken,
  verifyPassword,
  verifyTotpCode,
} from '@/lib/crypto';
import { AppError } from '@/lib/errors';
import { assertAssignableByTenantAdmin } from '@/lib/permissions';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';

export interface LoginInput {
  email: string;
  password: string;
  tenantSlug?: string;
  totpCode?: string;
  userAgent?: string;
}

export async function loginWithPassword(input: LoginInput, handleOverride?: DbClientHandle) {
  const email = input.email.trim().toLowerCase();

  return withSystemContext(async (tx) => {
    let targetUser: typeof users.$inferSelect | undefined;
    let tenantRow: typeof tenants.$inferSelect | undefined;

    if (input.tenantSlug) {
      const [t] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.slug, input.tenantSlug.trim().toLowerCase()))
        .limit(1);
      if (!t) {
        throw new AppError('INVALID_CREDENTIALS', 'Invalid email, password, or club identifier', 401);
      }
      tenantRow = t;
      const [u] = await tx
        .select()
        .from(users)
        .where(and(eq(users.scope, 'TENANT'), eq(users.tenantId, t.id), eq(users.email, email)))
        .limit(1);
      targetUser = u;
    } else {
      // Find matching user across platform or single matching tenant email
      const matches = await tx.select().from(users).where(eq(users.email, email));
      if (matches.length === 1) {
        targetUser = matches[0];
      } else if (matches.length > 1) {
        const platformMatch = matches.find((u) => u.scope === 'PLATFORM');
        if (platformMatch) {
          targetUser = platformMatch;
        } else {
          throw new AppError(
            'TENANT_REQUIRED',
            'Multiple club accounts match this email; please specify your club slug.',
            400
          );
        }
      }
    }

    if (!targetUser || !verifyPassword(input.password, targetUser.passwordHash)) {
      throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password', 401);
    }
    if (!targetUser.isActive) {
      throw new AppError('ACCOUNT_DISABLED', 'This user account has been deactivated', 403);
    }

    if (targetUser.mfaEnabled && targetUser.mfaSecret) {
      if (!input.totpCode) {
        throw new AppError('MFA_REQUIRED', 'Multi-factor authentication code is required', 401, {
          mfaRequired: true,
        });
      }
      if (!verifyTotpCode(targetUser.mfaSecret, input.totpCode)) {
        throw new AppError('INVALID_MFA', 'Invalid verification code', 401);
      }
    }

    if (targetUser.tenantId && !tenantRow) {
      const [t] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, targetUser.tenantId))
        .limit(1);
      tenantRow = t;
    }

    if (tenantRow && (tenantRow.lifecycleStatus === 'SUSPENDED' || tenantRow.lifecycleStatus === 'ARCHIVED')) {
      throw new AppError(
        'TENANT_SUSPENDED',
        `This club tenant is currently ${tenantRow.lifecycleStatus.toLowerCase()}.`,
        403
      );
    }

    let absoluteTimeoutHours = 24;
    if (tenantRow) {
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantRow.id))
        .limit(1);
      absoluteTimeoutHours = cfg?.sessionPolicy?.absoluteTimeoutHours ?? 24;
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + absoluteTimeoutHours * 3_600_000);

    const [session] = await tx
      .insert(sessions)
      .values({
        tokenHash,
        userId: targetUser.id,
        tenantId: targetUser.tenantId,
        expiresAt,
        lastActiveAt: now,
        userAgent: input.userAgent ?? null,
      })
      .returning();

    await tx.update(users).set({ lastLoginAt: now }).where(eq(users.id, targetUser.id));

    await writeAuditLog(tx, {
      tenantId: targetUser.tenantId,
      actor: {
        userId: targetUser.id,
        name: targetUser.fullName,
        role: targetUser.role,
      },
      category: 'IAM',
      action: 'USER_LOGIN',
      targetType: 'USER',
      targetId: targetUser.id,
      targetLabel: targetUser.email,
    });

    return {
      token: rawToken,
      expiresAt,
      sessionId: session.id,
      user: {
        id: targetUser.id,
        scope: targetUser.scope,
        tenantId: targetUser.tenantId,
        memberUuid: targetUser.memberUuid,
        email: targetUser.email,
        fullName: targetUser.fullName,
        role: targetUser.role,
      },
      tenantSlug: tenantRow?.slug ?? null,
    };
  }, handleOverride);
}

export async function logoutByToken(rawToken: string, handleOverride?: DbClientHandle) {
  const tokenHash = hashToken(rawToken);
  return withSystemContext(async (tx) => {
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenHash, tokenHash));
  }, handleOverride);
}

export async function requestPasswordRecovery(
  emailInput: string,
  tenantSlug?: string,
  handleOverride?: DbClientHandle
) {
  const email = emailInput.trim().toLowerCase();
  return withSystemContext(async (tx) => {
    let targetUser: typeof users.$inferSelect | undefined;
    if (tenantSlug) {
      const [t] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.slug, tenantSlug.trim().toLowerCase()))
        .limit(1);
      if (t) {
        const [u] = await tx
          .select()
          .from(users)
          .where(and(eq(users.tenantId, t.id), eq(users.email, email)))
          .limit(1);
        targetUser = u;
      }
    } else {
      const [u] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      targetUser = u;
    }

    // IAM-004: Always return the same non-disclosing acknowledgement
    let devPreviewToken: string | undefined;
    if (targetUser && targetUser.isActive) {
      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawToken);
      await tx.insert(passwordResetTokens).values({
        userId: targetUser.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 30 * 60_000),
      });
      if (process.env.NODE_ENV !== 'production') {
        devPreviewToken = rawToken;
      }
    }
    return {
      accepted: true,
      message: 'If a matching account exists, recovery instructions have been dispatched.',
      ...(devPreviewToken ? { devPreviewToken } : {}),
    };
  }, handleOverride);
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
  handleOverride?: DbClientHandle
) {
  if (newPassword.length < 8) {
    throw new AppError('WEAK_PASSWORD', 'Password must be at least 8 characters long', 400);
  }
  const tokenHash = hashToken(rawToken);
  return withSystemContext(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);

    if (!tokenRow || tokenRow.usedAt || tokenRow.expiresAt <= new Date()) {
      throw new AppError('INVALID_TOKEN', 'Recovery token is invalid or expired', 400);
    }

    const [user] = await tx.select().from(users).where(eq(users.id, tokenRow.userId)).limit(1);
    if (!user) throw new AppError('INVALID_TOKEN', 'Recovery token is invalid', 400);

    await tx
      .update(users)
      .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, tokenRow.id));

    // Revoke active sessions for security
    await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.userId, user.id));

    await writeAuditLog(tx, {
      tenantId: user.tenantId,
      actor: { userId: user.id, name: user.fullName, role: user.role },
      category: 'IAM',
      action: 'PASSWORD_RESET',
      targetType: 'USER',
      targetId: user.id,
      targetLabel: user.email,
    });

    return { reset: true };
  }, handleOverride);
}

export async function setupMfaSecret(userId: string, handleOverride?: DbClientHandle) {
  return withSystemContext(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new AppError('NOT_FOUND', 'User not found', 404);
    const secret = generateTotpSecret();
    await tx.update(users).set({ mfaSecret: secret, updatedAt: new Date() }).where(eq(users.id, userId));
    return {
      secret,
      otpauthUri: `otpauth://totp/ClubPro:${encodeURIComponent(user.email)}?secret=${secret}&issuer=ClubPro`,
    };
  }, handleOverride);
}

export async function verifyAndEnableMfa(
  userId: string,
  code: string,
  handleOverride?: DbClientHandle
) {
  return withSystemContext(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.mfaSecret) {
      throw new AppError('BAD_REQUEST', 'MFA setup has not been initiated', 400);
    }
    if (!verifyTotpCode(user.mfaSecret, code)) {
      throw new AppError('INVALID_MFA', 'Invalid authenticator code', 400);
    }
    await tx.update(users).set({ mfaEnabled: true, updatedAt: new Date() }).where(eq(users.id, userId));
    await writeAuditLog(tx, {
      tenantId: user.tenantId,
      actor: { userId: user.id, name: user.fullName, role: user.role },
      category: 'IAM',
      action: 'MFA_ENABLED',
      targetType: 'USER',
      targetId: user.id,
      targetLabel: user.email,
    });
    return { mfaEnabled: true };
  }, handleOverride);
}

export async function listTenantStaff(tenantId: string, handleOverride?: DbClientHandle) {
  return withSystemContext(async (tx) => {
    const rows = await tx
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        customPermissions: users.customPermissions,
        isActive: users.isActive,
        mfaEnabled: users.mfaEnabled,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.scope, 'TENANT'), eq(users.tenantId, tenantId)))
      .orderBy(asc(users.fullName));
    return rows;
  }, handleOverride);
}

export interface CreateTenantStaffInput {
  email: string;
  fullName: string;
  phone?: string;
  password: string;
  role: UserRole;
  customPermissions?: CustomPermissions;
}

export async function createTenantStaff(
  tenantId: string,
  actor: AuditActor,
  input: CreateTenantStaffInput,
  handleOverride?: DbClientHandle
) {
  try {
    assertAssignableByTenantAdmin(input.role, input.customPermissions);
  } catch (err) {
    throw new AppError(
      'FORBIDDEN_ROLE_ASSIGNMENT',
      err instanceof Error ? err.message : 'Role assignment not permitted',
      403
    );
  }

  const email = input.email.trim().toLowerCase();
  return withSystemContext(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.scope, 'TENANT'), eq(users.tenantId, tenantId), eq(users.email, email)))
      .limit(1);

    if (existing) {
      throw new AppError('DUPLICATE_EMAIL', `A user with email "${email}" already exists in this club`, 409);
    }

    const [createdRow] = await tx
      .insert(users)
      .values({
        scope: 'TENANT',
        tenantId,
        email,
        fullName: input.fullName.trim(),
        phone: input.phone ?? null,
        passwordHash: hashPassword(input.password),
        role: input.role,
        customPermissions: input.customPermissions ?? { grant: [], revoke: [] },
        isActive: true,
      })
      .returning();
    const created = {
      id: createdRow.id,
      email: createdRow.email,
      fullName: createdRow.fullName,
      phone: createdRow.phone,
      role: createdRow.role,
      customPermissions: createdRow.customPermissions,
      isActive: createdRow.isActive,
      createdAt: createdRow.createdAt,
    };

    await writeAuditLog(tx, {
      tenantId,
      actor,
      category: 'IAM',
      action: 'STAFF_CREATED',
      targetType: 'USER',
      targetId: created.id,
      targetLabel: `${created.fullName} (${created.role})`,
      afterState: { email: created.email, role: created.role },
    });

    return created;
  }, handleOverride);
}

export interface UpdateTenantStaffInput {
  fullName?: string;
  phone?: string | null;
  role?: UserRole;
  customPermissions?: CustomPermissions;
  isActive?: boolean;
  reason?: string;
}

export async function updateTenantStaff(
  tenantId: string,
  actor: AuditActor,
  staffUserId: string,
  input: UpdateTenantStaffInput,
  handleOverride?: DbClientHandle
) {
  if (input.role || input.customPermissions) {
    try {
      assertAssignableByTenantAdmin(
        input.role ?? 'CLUB_ADMIN',
        input.customPermissions
      );
    } catch (err) {
      throw new AppError(
        'FORBIDDEN_ROLE_ASSIGNMENT',
        err instanceof Error ? err.message : 'Role assignment not permitted',
        403
      );
    }
  }

  return withSystemContext(async (tx) => {
    const [existing] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, staffUserId), eq(users.tenantId, tenantId), eq(users.scope, 'TENANT')))
      .limit(1);

    if (!existing) {
      throw new AppError('NOT_FOUND', 'Staff user not found in this tenant', 404);
    }

    const [updatedRow] = await tx
      .update(users)
      .set({
        fullName: input.fullName ?? existing.fullName,
        phone: input.phone !== undefined ? input.phone : existing.phone,
        role: input.role ?? existing.role,
        customPermissions: input.customPermissions ?? existing.customPermissions,
        isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id))
      .returning();
    const updated = {
      id: updatedRow.id,
      email: updatedRow.email,
      fullName: updatedRow.fullName,
      phone: updatedRow.phone,
      role: updatedRow.role,
      customPermissions: updatedRow.customPermissions,
      isActive: updatedRow.isActive,
    };

    if (input.isActive === false) {
      await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.userId, existing.id));
    }

    await writeAuditLog(tx, {
      tenantId,
      actor,
      category: 'IAM',
      action: 'STAFF_UPDATED',
      targetType: 'USER',
      targetId: updated.id,
      targetLabel: updated.email,
      reason: input.reason ?? null,
      beforeState: { role: existing.role, isActive: existing.isActive },
      afterState: { role: updated.role, isActive: updated.isActive },
    });

    return updated;
  }, handleOverride);
}
