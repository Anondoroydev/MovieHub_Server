import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import {
  createPermissionController,
  createRoleController,
  deletePermissionController,
  deleteRoleController,
  listPermissionsController,
  listRolesController,
  replaceRolePermissionsController,
  updateRoleController,
} from './role.controller.ts';

export const roleRouter = Router();
export const permissionRouter = Router();

roleRouter.use(authenticate);
roleRouter.use(requirePermission('roles.read'));
roleRouter.get('/', listRolesController);
roleRouter.post('/', requirePermission('roles.manage'), createRoleController);
roleRouter.patch('/:id', requirePermission('roles.manage'), updateRoleController);
roleRouter.put('/:id/permissions', requirePermission('roles.manage'), replaceRolePermissionsController);
roleRouter.delete('/:id', requirePermission('roles.manage'), deleteRoleController);

permissionRouter.use(authenticate);
permissionRouter.use(requirePermission('roles.read'));
permissionRouter.get('/', listPermissionsController);
permissionRouter.post('/', requirePermission('permissions.manage'), createPermissionController);
permissionRouter.delete('/:id', requirePermission('permissions.manage'), deletePermissionController);
