import { Prisma, UserStatus } from '@prisma/client';
import { prisma } from '../../config/database.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { writeAudit } from '../audit-logs/audit.service.ts';
import { resendVerification } from '../auth/auth.service.ts';
import { ensureEmailDeliveryConfigured } from '../../services/email.service.ts';

const safeUserSelect = {
  id: true,
  email: true,
  displayName: true,
  avatarUrl: true,
  status: true,
  emailVerifiedAt: true,
  blockedAt: true,
  blockedReason: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

export const getProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      displayName: true,
      avatarUrl: true,
      status: true,
      emailVerifiedAt: true,
      createdAt: true,
      updatedAt: true,
      role: { select: { id: true, name: true } },
      accounts: { select: { provider: true, createdAt: true } },
      _count: { select: { favorites: true, watchHistory: true } },
    },
  });
  if (!user) throw new ApiError(404, 'User account not found.', 'user_not_found');
  const { emailVerifiedAt, ...profile } = user;
  return {
    ...profile,
    emailVerified: Boolean(emailVerifiedAt),
  };
};

export const updateProfile = async (
  userId: string,
  input: { displayName?: string; avatarUrl?: string | null },
) => {
  const user = await prisma.user.update({
    where: { id: userId },
    data: input,
    select: { id: true, email: true, displayName: true, avatarUrl: true, updatedAt: true },
  });
  await writeAudit({ actorId: userId, action: 'user.profile.update', entityType: 'user', entityId: userId });
  return user;
};

export const listUsers = async (query: { page: number; pageSize: number; search?: string; status?: UserStatus; role?: string }) => {
  const where: Prisma.UserWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { role: { name: query.role } } : {}),
    ...(query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: 'insensitive' } },
            { displayName: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: safeUserSelect,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { data: users, pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } };
};

export const getAdminUser = async (id: string) => {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...safeUserSelect,
      accounts: { select: { provider: true, createdAt: true } },
      _count: { select: { favorites: true, watchHistory: true, views: true, downloads: true } },
      watchHistory: {
        orderBy: { lastWatchedAt: 'desc' },
        take: 20,
        select: {
          positionSec: true,
          lastWatchedAt: true,
          completedAt: true,
          movie: { select: { id: true, title: true, slug: true, isPublished: true } },
        },
      },
    },
  });
  if (!user) throw new ApiError(404, 'User account not found.', 'user_not_found');
  return user;
};

export const createManagedUser = async (
  actor: { id: string; role: string },
  input: { email: string; displayName: string; role: string },
) => {
  ensureEmailDeliveryConfigured();
  if (input.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new ApiError(403, 'Only a Super Admin can assign the Super Admin role.', 'role_assignment_denied');
  }
  const role = await prisma.role.findUnique({ where: { name: input.role } });
  if (!role) throw new ApiError(404, 'Role not found.', 'role_not_found');

  const user = await prisma.user.create({
    data: {
      email: input.email,
      displayName: input.displayName,
      roleId: role.id,
      status: UserStatus.PENDING_VERIFICATION,
    },
    select: { id: true, email: true, displayName: true, role: { select: { name: true } } },
  });
  await resendVerification(user.email);
  await writeAudit({
    actorId: actor.id,
    action: 'admin.user.create',
    entityType: 'user',
    entityId: user.id,
    metadata: { role: user.role.name },
  });
  return user;
};

export const changeUserStatus = async (
  actor: { id: string; role: string },
  id: string,
  input: { blocked: boolean; reason?: string },
) => {
  if (actor.id === id && input.blocked) throw new ApiError(400, 'You cannot block your own account.', 'self_block_denied');
  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new ApiError(404, 'User account not found.', 'user_not_found');
    if (target.role.name === 'super_admin' && actor.role !== 'super_admin') {
      throw new ApiError(403, 'Only a Super Admin can change a Super Admin account.', 'protected_role');
    }

    if (input.blocked && target.role.name === 'super_admin') {
      const activeAdmins = await tx.user.count({
        where: { role: { name: 'super_admin' }, status: UserStatus.ACTIVE },
      });
      if (activeAdmins <= 1) throw new ApiError(409, 'The last active Super Admin cannot be blocked.', 'last_super_admin');
    }

    const updated = await tx.user.update({
      where: { id },
      data: input.blocked
        ? { status: UserStatus.BLOCKED, blockedAt: new Date(), blockedReason: input.reason || null }
        : {
            status: target.emailVerifiedAt ? UserStatus.ACTIVE : UserStatus.PENDING_VERIFICATION,
            blockedAt: null,
            blockedReason: null,
          },
      select: safeUserSelect,
    });
    if (input.blocked) {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: input.blocked ? 'admin.user.block' : 'admin.user.unblock',
        entityType: 'user',
        entityId: id,
        metadata: { reason: input.reason || null },
      },
    });
    return updated;
  });
};

export const changeUserRole = async (actor: { id: string; role: string }, id: string, roleName: string) => {
  if (roleName === 'super_admin' && actor.role !== 'super_admin') {
    throw new ApiError(403, 'Only a Super Admin can assign the Super Admin role.', 'role_assignment_denied');
  }
  return prisma.$transaction(async (tx) => {
    const [target, role] = await Promise.all([
      tx.user.findUnique({ where: { id }, include: { role: true } }),
      tx.role.findUnique({ where: { name: roleName } }),
    ]);
    if (!target) throw new ApiError(404, 'User account not found.', 'user_not_found');
    if (!role) throw new ApiError(404, 'Role not found.', 'role_not_found');
    if (target.role.name === 'super_admin' && actor.role !== 'super_admin') {
      throw new ApiError(403, 'Only a Super Admin can change a Super Admin role.', 'protected_role');
    }
    if (target.role.name === 'super_admin' && roleName !== 'super_admin') {
      const count = await tx.user.count({ where: { role: { name: 'super_admin' }, status: UserStatus.ACTIVE } });
      if (count <= 1) throw new ApiError(409, 'The last active Super Admin cannot be demoted.', 'last_super_admin');
    }
    const updated = await tx.user.update({
      where: { id },
      data: { roleId: role.id },
      select: safeUserSelect,
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'admin.user.role_change',
        entityType: 'user',
        entityId: id,
        metadata: { from: target.role.name, to: roleName },
      },
    });
    return updated;
  });
};

export const deleteUser = async (actor: { id: string; role: string }, id: string): Promise<void> => {
  if (actor.id === id) throw new ApiError(400, 'You cannot delete your own account.', 'self_delete_denied');
  await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new ApiError(404, 'User account not found.', 'user_not_found');
    if (target.role.name === 'super_admin') {
      if (actor.role !== 'super_admin') throw new ApiError(403, 'Only a Super Admin can delete a Super Admin.', 'protected_role');
      const count = await tx.user.count({ where: { role: { name: 'super_admin' }, status: UserStatus.ACTIVE } });
      if (count <= 1) throw new ApiError(409, 'The last active Super Admin cannot be deleted.', 'last_super_admin');
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'admin.user.delete',
        entityType: 'user',
        entityId: id,
        metadata: { email: target.email },
      },
    });
    await tx.user.delete({ where: { id } });
  });
};
