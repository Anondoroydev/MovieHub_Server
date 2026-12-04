import { asyncHandler } from '../../utils/asyncHandler.ts';
import { ApiError } from '../../utils/ApiError.ts';
import {
  adminCreateUserSchema,
  profileUpdateSchema,
  userIdSchema,
  userListSchema,
  userRoleSchema,
  userStatusSchema,
} from './user.validation.ts';
import {
  changeUserRole,
  changeUserStatus,
  createManagedUser,
  deleteUser,
  getAdminUser,
  getProfile,
  listUsers,
  updateProfile,
} from './user.service.ts';

const actor = (req: Express.Request) => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return { id: req.auth.id, role: req.auth.role };
};

export const getMeController = asyncHandler(async (req, res) => {
  res.json({ data: await getProfile(actor(req).id) });
});

export const updateMeController = asyncHandler(async (req, res) => {
  res.json({ data: await updateProfile(actor(req).id, profileUpdateSchema.parse(req.body)) });
});

export const listUsersController = asyncHandler(async (req, res) => {
  res.json(await listUsers(userListSchema.parse(req.query)));
});

export const getUserController = asyncHandler(async (req, res) => {
  const { id } = userIdSchema.parse(req.params);
  res.json({ data: await getAdminUser(id) });
});

export const createUserController = asyncHandler(async (req, res) => {
  const created = await createManagedUser(actor(req), adminCreateUserSchema.parse(req.body));
  res.status(201).json({ data: created });
});

export const updateUserStatusController = asyncHandler(async (req, res) => {
  const { id } = userIdSchema.parse(req.params);
  res.json({ data: await changeUserStatus(actor(req), id, userStatusSchema.parse(req.body)) });
});

export const updateUserRoleController = asyncHandler(async (req, res) => {
  const { id } = userIdSchema.parse(req.params);
  const { role } = userRoleSchema.parse(req.body);
  res.json({ data: await changeUserRole(actor(req), id, role) });
});

export const deleteUserController = asyncHandler(async (req, res) => {
  const { id } = userIdSchema.parse(req.params);
  await deleteUser(actor(req), id);
  res.status(204).end();
});
