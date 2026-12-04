import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import {
  createCategoryController,
  createGenreController,
  deleteCategoryController,
  deleteGenreController,
  listCategoriesController,
  listAdminCategoriesController,
  listGenresController,
  updateCategoryController,
  updateGenreController,
} from './taxonomy.controller.ts';

export const genreRouter = Router();
export const categoryRouter = Router();
export const adminCategoryRouter = Router();

genreRouter.get('/', listGenresController);
genreRouter.post('/', authenticate, requirePermission('genres.manage'), createGenreController);
genreRouter.patch('/:id', authenticate, requirePermission('genres.manage'), updateGenreController);
genreRouter.delete('/:id', authenticate, requirePermission('genres.manage'), deleteGenreController);

categoryRouter.get('/', listCategoriesController);
categoryRouter.post('/', authenticate, requirePermission('categories.manage'), createCategoryController);
categoryRouter.patch('/:id', authenticate, requirePermission('categories.manage'), updateCategoryController);
categoryRouter.delete('/:id', authenticate, requirePermission('categories.manage'), deleteCategoryController);

adminCategoryRouter.use(authenticate, requirePermission('categories.read'));
adminCategoryRouter.get('/', listAdminCategoriesController);
