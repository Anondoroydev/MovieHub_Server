import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import {
  createUserController,
  deleteUserController,
  getMeController,
  getUserController,
  listUsersController,
  updateMeController,
  updateUserRoleController,
  updateUserStatusController,
} from './user.controller.ts';

export const userRouter = Router();
export const adminUserRouter = Router();

userRouter.use(authenticate);
userRouter.get('/me', getMeController);
userRouter.patch('/me', updateMeController);

adminUserRouter.use(authenticate);
adminUserRouter.get('/', requirePermission('users.read'), listUsersController);
adminUserRouter.post('/', requirePermission('users.manage'), createUserController);
adminUserRouter.get('/:id', requirePermission('users.read'), getUserController);
adminUserRouter.patch('/:id/status', requirePermission('users.block'), updateUserStatusController);
adminUserRouter.patch('/:id/role', requirePermission('users.assign_role'), updateUserRoleController);
adminUserRouter.delete('/:id', requirePermission('users.delete'), deleteUserController);
