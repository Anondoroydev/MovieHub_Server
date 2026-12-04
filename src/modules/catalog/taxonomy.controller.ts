import { ApiError } from '../../utils/ApiError.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import {
  createCategory,
  createGenre,
  deleteCategory,
  deleteGenre,
  listCategories,
  listGenres,
  updateCategory,
  updateGenre,
} from './taxonomy.service.ts';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  genreCreateSchema,
  genreUpdateSchema,
  taxonomyIdSchema,
} from './taxonomy.validation.ts';

const actorId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};

export const listGenresController = asyncHandler(async (_req, res) => {
  res.json({ data: await listGenres() });
});
export const listCategoriesController = asyncHandler(async (req, res) => {
  res.json({ data: await listCategories() });
});
export const listAdminCategoriesController = asyncHandler(async (_req, res) => {
  res.json({ data: await listCategories(true) });
});
export const createGenreController = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createGenre(actorId(req), genreCreateSchema.parse(req.body)) });
});
export const updateGenreController = asyncHandler(async (req, res) => {
  const { id } = taxonomyIdSchema.parse(req.params);
  res.json({ data: await updateGenre(actorId(req), id, genreUpdateSchema.parse(req.body)) });
});
export const deleteGenreController = asyncHandler(async (req, res) => {
  const { id } = taxonomyIdSchema.parse(req.params);
  await deleteGenre(actorId(req), id);
  res.status(204).end();
});
export const createCategoryController = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createCategory(actorId(req), categoryCreateSchema.parse(req.body)) });
});
export const updateCategoryController = asyncHandler(async (req, res) => {
  const { id } = taxonomyIdSchema.parse(req.params);
  res.json({ data: await updateCategory(actorId(req), id, categoryUpdateSchema.parse(req.body)) });
});
export const deleteCategoryController = asyncHandler(async (req, res) => {
  const { id } = taxonomyIdSchema.parse(req.params);
  await deleteCategory(actorId(req), id);
  res.status(204).end();
});
