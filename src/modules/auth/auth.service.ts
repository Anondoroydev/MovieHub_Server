import { randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { Prisma, UserStatus } from '@prisma/client';
import { prisma } from '../../config/database.ts';
import { env } from '../../config/env.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { createOpaqueToken, createAccessToken, hashSecret, refreshTokenExpiry } from '../../services/token.service.ts';
import { ensureEmailDeliveryConfigured, sendPasswordResetEmail, sendVerificationEmail } from '../../services/email.service.ts';
import { verifyGoogleCredential, type GoogleIdentity } from '../../services/google.service.ts';
import type { LoginInput, RegisterInput } from './auth.validation.ts';

const SALT_ROUNDS = 12;

const userInclude = { role: { select: { name: true } } } satisfies Prisma.UserInclude;
type UserWithRole = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export type PublicUser = {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  status: UserStatus;
  emailVerified: boolean;
};

export type AuthSession = { accessToken: string; refreshToken: string; user: PublicUser };

const publicUser = (user: UserWithRole): PublicUser => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
  avatarUrl: user.avatarUrl,
  role: user.role.name,
  status: user.status,
  emailVerified: Boolean(user.emailVerifiedAt),
});

const createVerification = async (userId: string, email: string, displayName: string): Promise<void> => {
  const token = createOpaqueToken();
  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.emailVerificationToken.create({
      data: { userId, tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    }),
  ]);
  await sendVerificationEmail(email, displayName, token);
};

const createSession = async (user: UserWithRole, familyId = randomUUID()): Promise<AuthSession> => {
  const refreshToken = createOpaqueToken();
  const accessToken = await createAccessToken(user.id);
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashSecret(refreshToken),
      familyId,
      expiresAt: refreshTokenExpiry(),
    },
  });
  return { accessToken, refreshToken, user: publicUser(user) };
};

const ensureActive = (user: Pick<UserWithRole, 'status' | 'emailVerifiedAt'>): void => {
  if (user.status === UserStatus.BLOCKED) throw new ApiError(403, 'This account has been blocked.', 'account_blocked');
  if (user.status !== UserStatus.ACTIVE || !user.emailVerifiedAt) {
    throw new ApiError(403, 'Verify your email address before signing in.', 'email_not_verified');
  }
};

export const register = async (input: RegisterInput): Promise<{ id: string; email: string }> => {
  ensureEmailDeliveryConfigured();
  const role = await prisma.role.findUnique({ where: { name: 'user' } });
  if (!role) throw new ApiError(500, 'Default user role is missing. Run the database seed.', 'role_not_seeded');
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      displayName: input.displayName,
      roleId: role.id,
      status: UserStatus.PENDING_VERIFICATION,
    },
    select: { id: true, email: true, displayName: true },
  });
  await createVerification(user.id, user.email, user.displayName);
  return { id: user.id, email: user.email };
};

export const verifyEmail = async (token: string): Promise<void> => {
  const tokenHash = hashSecret(token);
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt <= now) return false;
    const user = await tx.user.findUnique({ where: { id: record.userId }, select: { status: true } });
    if (!user || user.status === UserStatus.BLOCKED) {
      throw new ApiError(403, 'This account has been blocked.', 'account_blocked');
    }
    await tx.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: now } });
    await tx.user.update({
      where: { id: record.userId },
      data: { status: UserStatus.ACTIVE, emailVerifiedAt: now },
    });
    return true;
  });
  if (!result) throw new ApiError(400, 'This verification link is invalid or expired.', 'invalid_verification_token');
};

export const resendVerification = async (email: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.emailVerifiedAt || user.status === UserStatus.BLOCKED) return;
  await createVerification(user.id, user.email, user.displayName);
};

export const login = async (input: LoginInput): Promise<AuthSession> => {
  const user = await prisma.user.findUnique({ where: { email: input.email }, include: userInclude });
  const passwordMatches = user?.passwordHash ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!user || !passwordMatches) throw new ApiError(401, 'Email or password is incorrect.', 'invalid_credentials');
  ensureActive(user);
  return createSession(user);
};

export const refreshSession = async (rawToken: string | undefined): Promise<AuthSession> => {
  if (!rawToken) throw new ApiError(401, 'Refresh token is missing.', 'refresh_token_missing');
  const tokenHash = hashSecret(rawToken);
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const record = await tx.refreshToken.findUnique({ where: { tokenHash }, include: { user: { include: userInclude } } });
    if (!record) return { invalid: true as const };
    if (record.revokedAt) {
      await tx.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: now } });
      return { invalid: true as const };
    }
    if (record.expiresAt <= now || record.user.status !== UserStatus.ACTIVE || !record.user.emailVerifiedAt) {
      await tx.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: now } });
      return { invalid: true as const };
    }

    const nextRefreshToken = createOpaqueToken();
    const nextHash = hashSecret(nextRefreshToken);
    const changed = await tx.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: now, replacedBy: nextHash },
    });
    if (changed.count !== 1) {
      await tx.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: now } });
      return { invalid: true as const };
    }
    await tx.refreshToken.create({
      data: {
        userId: record.userId,
        tokenHash: nextHash,
        familyId: record.familyId,
        expiresAt: refreshTokenExpiry(),
      },
    });
    return { invalid: false as const, user: record.user, refreshToken: nextRefreshToken };
  });
  if (result.invalid) throw new ApiError(401, 'Refresh token is invalid or expired.', 'invalid_refresh_token');
  ensureActive(result.user);
  return {
    accessToken: await createAccessToken(result.user.id),
    refreshToken: result.refreshToken,
    user: publicUser(result.user),
  };
};

export const logout = async (rawToken: string | undefined): Promise<void> => {
  if (!rawToken) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashSecret(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
};

export const requestPasswordReset = async (email: string): Promise<void> => {
  if (!env.SMTP_HOST || !env.EMAIL_FROM) throw new ApiError(503, 'Email delivery is not configured.', 'email_unavailable');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== UserStatus.ACTIVE) return;

  const token = createOpaqueToken();
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    }),
  ]);
  await sendPasswordResetEmail(user.email, user.displayName, token);
};

export const resetPassword = async (token: string, newPassword: string): Promise<void> => {
  const tokenHash = hashSecret(token);
  const now = new Date();
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const updated = await prisma.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt <= now) return false;
    await tx.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: now } });
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await tx.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } });
    return true;
  });
  if (!updated) throw new ApiError(400, 'This password reset link is invalid or expired.', 'invalid_reset_token');
};

export const changePassword = async (userId: string, currentPassword: string, newPassword: string): Promise<void> => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user?.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(401, 'Current password is incorrect.', 'invalid_credentials');
  }
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
};

export const linkGoogleAccount = async (userId: string, idToken: string): Promise<void> => {
  const identity = await verifyGoogleCredential(idToken);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
  if (!user || user.status !== UserStatus.ACTIVE) throw new ApiError(401, 'Account is unavailable.', 'account_unavailable');
  if (user.email.toLowerCase() !== identity.email) {
    throw new ApiError(409, 'Sign in to Google with the same verified email address to link accounts.', 'email_mismatch');
  }
  await prisma.account.create({
    data: { userId, provider: 'GOOGLE', providerAccountId: identity.providerAccountId },
  });
};

export const signInWithGoogle = async (identity: GoogleIdentity): Promise<AuthSession> => {
  let user = await prisma.user.findFirst({
    where: { accounts: { some: { provider: 'GOOGLE', providerAccountId: identity.providerAccountId } } },
    include: userInclude,
  });

  if (!user) {
    const existing = await prisma.user.findUnique({ where: { email: identity.email }, include: userInclude });
    if (existing) {
      if (existing.status === UserStatus.BLOCKED) throw new ApiError(403, 'This account has been blocked.', 'account_blocked');
      await prisma.account.create({
        data: { userId: existing.id, provider: 'GOOGLE', providerAccountId: identity.providerAccountId },
      });
      user = await prisma.user.update({
        where: { id: existing.id },
        data: {
          emailVerifiedAt: existing.emailVerifiedAt || new Date(),
          status: UserStatus.ACTIVE,
          avatarUrl: existing.avatarUrl || identity.avatarUrl,
        },
        include: userInclude,
      });
    } else {
      const role = await prisma.role.findUnique({ where: { name: 'user' } });
      if (!role) throw new ApiError(500, 'Default user role is missing. Run the database seed.', 'role_not_seeded');
      user = await prisma.user.create({
        data: {
          email: identity.email,
          displayName: identity.displayName,
          avatarUrl: identity.avatarUrl,
          emailVerifiedAt: new Date(),
          status: UserStatus.ACTIVE,
          roleId: role.id,
          accounts: { create: { provider: 'GOOGLE', providerAccountId: identity.providerAccountId } },
        },
        include: userInclude,
      });
    }
  }

  ensureActive(user);
  return createSession(user);
};

export const stateMatches = (a: string | undefined, b: string): boolean => {
  if (!a || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
};
