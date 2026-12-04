import { Router } from 'express';
import { auditRouter } from '../modules/audit-logs/audit.routes.ts';
import { authRouter } from '../modules/auth/auth.routes.ts';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.ts';
import { adminCategoryRouter, categoryRouter, genreRouter } from '../modules/catalog/taxonomy.routes.ts';
import { favoriteRouter } from '../modules/favorites/favorite.controller.ts';
import { adminMovieRouter, downloadRouter, publicMovieRouter, streamRouter } from '../modules/movies/movie.routes.ts';
import { permissionRouter, roleRouter } from '../modules/roles/role.routes.ts';
import { adminUserRouter, userRouter } from '../modules/users/user.routes.ts';
import { watchHistoryRouter } from '../modules/watch-history/watch-history.controller.ts';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/admin/users', adminUserRouter);
apiRouter.use('/movies', publicMovieRouter);
apiRouter.use('/genres', genreRouter);
apiRouter.use('/categories', categoryRouter);
apiRouter.use('/admin/categories', adminCategoryRouter);
apiRouter.use('/favorites', favoriteRouter);
apiRouter.use('/watch-history', watchHistoryRouter);
apiRouter.use('/admin/movies', adminMovieRouter);
apiRouter.use('/admin/dashboard', dashboardRouter);
apiRouter.use('/admin/roles', roleRouter);
apiRouter.use('/admin/permissions', permissionRouter);
apiRouter.use('/admin/logs', auditRouter);
apiRouter.use('/stream', streamRouter);
apiRouter.use('/downloads', downloadRouter);
