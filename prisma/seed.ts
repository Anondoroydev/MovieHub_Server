import bcrypt from 'bcrypt';
import { env } from '../src/config/env.ts';
import { prisma } from '../src/config/database.ts';
import { PERMISSIONS } from '../src/constants/permissions.ts';

const roleDefinitions = [
  { name: 'super_admin', description: 'Full platform access.', keys: ['*'] },
  {
    name: 'admin',
    description: 'Manage users, catalog, and platform operations.',
    keys: [
      'dashboard.read', 'users.read', 'users.manage', 'users.block', 'users.delete', 'users.assign_role',
      'movies.read', 'movies.create', 'movies.update', 'movies.delete', 'movies.publish', 'movies.feature', 'movies.upload',
      'categories.read', 'categories.manage', 'genres.read', 'genres.manage', 'roles.read', 'audit_logs.read',
    ],
  },
  {
    name: 'moderator',
    description: 'Manage catalog content without platform administration.',
    keys: [
      'movies.read', 'movies.create', 'movies.update', 'movies.upload',
      'categories.read', 'categories.manage', 'genres.read', 'genres.manage',
    ],
  },
  { name: 'user', description: 'Standard MovieHub account.', keys: [] },
] as const;

const seed = async (): Promise<void> => {
  const permissions = new Map<string, string>();
  for (const definition of PERMISSIONS) {
    const permission = await prisma.permission.upsert({
      where: { key: definition.key },
      update: { description: definition.description },
      create: { key: definition.key, description: definition.description },
      select: { id: true, key: true },
    });
    permissions.set(permission.key, permission.id);
  }

  const roles = new Map<string, string>();
  for (const definition of roleDefinitions) {
    const role = await prisma.role.upsert({
      where: { name: definition.name },
      update: { description: definition.description, isSystem: true },
      create: { name: definition.name, description: definition.description, isSystem: true },
      select: { id: true, name: true },
    });
    roles.set(role.name, role.id);
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (definition.keys.length > 0) {
      await prisma.rolePermission.createMany({
        data: definition.keys.map((key) => ({ roleId: role.id, permissionId: permissions.get(key)! })),
      });
    }
  }

  if (env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD) {
    const existing = await prisma.user.findUnique({
      where: { email: env.SUPER_ADMIN_EMAIL.toLowerCase() },
      include: { role: { select: { name: true } } },
    });
    if (existing && existing.role.name !== 'super_admin') {
      throw new Error('Configured SUPER_ADMIN_EMAIL already belongs to a non-super-admin user.');
    }
    if (!existing) {
      await prisma.user.create({
        data: {
          email: env.SUPER_ADMIN_EMAIL.toLowerCase(),
          passwordHash: await bcrypt.hash(env.SUPER_ADMIN_PASSWORD, 12),
          displayName: 'MovieHub Super Admin',
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
          roleId: roles.get('super_admin')!,
        },
      });
      console.info('Created the configured first Super Admin account.');
    }
  }
};

try {
  await seed();
} finally {
  await prisma.$disconnect();
}
