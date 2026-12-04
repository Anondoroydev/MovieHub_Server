import { prisma } from '../../config/database.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { PERMISSIONS } from '../../constants/permissions.ts';
import { writeAudit } from '../audit-logs/audit.service.ts';

export const listRoles = () => prisma.role.findMany({
  orderBy: { name: 'asc' },
  include: {
    permissions: { include: { permission: { select: { id: true, key: true, description: true } } } },
    _count: { select: { users: true } },
  },
});

export const createRole = async (actorId: string, input: { name: string; description?: string }) => {
  const role = await prisma.role.create({ data: input });
  await writeAudit({ actorId, action: 'admin.role.create', entityType: 'role', entityId: role.id, metadata: { name: role.name } });
  return role;
};

export const updateRole = async (actorId: string, id: string, input: { description?: string | null }) => {
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) throw new ApiError(404, 'Role not found.', 'role_not_found');
  const updated = await prisma.role.update({ where: { id }, data: input });
  await writeAudit({ actorId, action: 'admin.role.update', entityType: 'role', entityId: id });
  return updated;
};

export const deleteRole = async (actorId: string, id: string): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw new ApiError(404, 'Role not found.', 'role_not_found');
    if (role.isSystem) throw new ApiError(409, 'System roles cannot be deleted.', 'system_role');
    if (role._count.users > 0) throw new ApiError(409, 'A role assigned to users cannot be deleted.', 'role_in_use');
    await tx.auditLog.create({
      data: { actorId, action: 'admin.role.delete', entityType: 'role', entityId: id, metadata: { name: role.name } },
    });
    await tx.role.delete({ where: { id } });
  });
};

export const replaceRolePermissions = async (actorId: string, roleId: string, keys: string[]) => {
  const uniqueKeys = [...new Set(keys)];
  return prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id: roleId } });
    if (!role) throw new ApiError(404, 'Role not found.', 'role_not_found');
    if (role.name === 'super_admin' && (uniqueKeys.length !== 1 || uniqueKeys[0] !== '*')) {
      throw new ApiError(409, 'The Super Admin role must retain its wildcard permission.', 'protected_role_permissions');
    }
    if (role.name !== 'super_admin' && uniqueKeys.includes('*')) {
      throw new ApiError(400, 'The wildcard permission can only be assigned to the Super Admin role.', 'invalid_role_permission');
    }
    const permissions = await tx.permission.findMany({ where: { key: { in: uniqueKeys } }, select: { id: true, key: true } });
    if (permissions.length !== uniqueKeys.length) {
      const found = new Set(permissions.map(({ key }) => key));
      throw new ApiError(400, 'One or more permissions do not exist.', 'unknown_permissions', uniqueKeys.filter((key) => !found.has(key)));
    }
    await tx.rolePermission.deleteMany({ where: { roleId } });
    if (permissions.length) {
      await tx.rolePermission.createMany({ data: permissions.map(({ id }) => ({ roleId, permissionId: id })) });
    }
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'admin.role.permissions.replace',
        entityType: 'role',
        entityId: roleId,
        metadata: { permissions: uniqueKeys },
      },
    });
    return tx.role.findUniqueOrThrow({
      where: { id: roleId },
      include: { permissions: { include: { permission: { select: { id: true, key: true } } } } },
    });
  });
};

export const listPermissions = () => prisma.permission.findMany({ orderBy: { key: 'asc' } });

export const createPermission = async (actorId: string, input: { key: string; description?: string }) => {
  const permission = await prisma.permission.create({ data: input });
  await writeAudit({ actorId, action: 'admin.permission.create', entityType: 'permission', entityId: permission.id, metadata: { key: permission.key } });
  return permission;
};

export const deletePermission = async (actorId: string, id: string): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    const permission = await tx.permission.findUnique({ where: { id }, include: { roles: { select: { roleId: true } } } });
    if (!permission) throw new ApiError(404, 'Permission not found.', 'permission_not_found');
    if (PERMISSIONS.some(({ key }) => key === permission.key)) {
      throw new ApiError(409, 'Built-in permissions cannot be deleted.', 'system_permission');
    }
    if (permission.roles.length) throw new ApiError(409, 'Remove this permission from roles before deleting it.', 'permission_in_use');
    await tx.auditLog.create({
      data: { actorId, action: 'admin.permission.delete', entityType: 'permission', entityId: id, metadata: { key: permission.key } },
    });
    await tx.permission.delete({ where: { id } });
  });
};
