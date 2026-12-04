import { asyncHandler } from '../../utils/asyncHandler.ts';
import { ApiError } from '../../utils/ApiError.ts';
import {
  createPermission,
  createRole,
  deletePermission,
  deleteRole,
  listPermissions,
  listRoles,
  replaceRolePermissions,
  updateRole,
} from './role.service.ts';
import {
  permissionCreateSchema,
  roleCreateSchema,
  roleIdSchema,
  rolePermissionSchema,
  roleUpdateSchema,
} from './role.validation.ts';

const actorId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};

export const listRolesController = asyncHandler(async (_req, res) => {
  res.json({ data: await listRoles() });
});
export const createRoleController = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createRole(actorId(req), roleCreateSchema.parse(req.body)) });
});
export const updateRoleController = asyncHandler(async (req, res) => {
  const { id } = roleIdSchema.parse(req.params);
  res.json({ data: await updateRole(actorId(req), id, roleUpdateSchema.parse(req.body)) });
});
export const deleteRoleController = asyncHandler(async (req, res) => {
  const { id } = roleIdSchema.parse(req.params);
  await deleteRole(actorId(req), id);
  res.status(204).end();
});
export const replaceRolePermissionsController = asyncHandler(async (req, res) => {
  const { id } = roleIdSchema.parse(req.params);
  const { permissions } = rolePermissionSchema.parse(req.body);
  res.json({ data: await replaceRolePermissions(actorId(req), id, permissions) });
});
export const listPermissionsController = asyncHandler(async (_req, res) => {
  res.json({ data: await listPermissions() });
});
export const createPermissionController = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createPermission(actorId(req), permissionCreateSchema.parse(req.body)) });
});
export const deletePermissionController = asyncHandler(async (req, res) => {
  const { id } = roleIdSchema.parse(req.params);
  await deletePermission(actorId(req), id);
  res.status(204).end();
});
