import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import {
  createMovieController,
  deleteMovieController,
  downloadMovieController,
  featureMovieController,
  getAdminMovieController,
  getMovieController,
  latestMoviesController,
  listAdminMoviesController,
  listMoviesController,
  popularMoviesController,
  publishMovieController,
  streamMovieController,
  streamMetadataController,
  updateMovieController,
  uploadMovieMediaController,
  featuredMoviesController,
} from './movie.controller.ts';
import { deleteSubtitleController, uploadSubtitleController } from './subtitle.controller.ts';

export const publicMovieRouter = Router();
export const adminMovieRouter = Router();
export const streamRouter = Router();
export const downloadRouter = Router();

publicMovieRouter.get('/', listMoviesController);
publicMovieRouter.get('/latest', latestMoviesController);
publicMovieRouter.get('/popular', popularMoviesController);
publicMovieRouter.get('/featured', featuredMoviesController);
publicMovieRouter.get('/:slug', getMovieController);

adminMovieRouter.use(authenticate, requirePermission('movies.read'));
adminMovieRouter.get('/', listAdminMoviesController);
adminMovieRouter.get('/:id', getAdminMovieController);
adminMovieRouter.post('/', requirePermission('movies.create'), createMovieController);
adminMovieRouter.patch('/:id', requirePermission('movies.update'), updateMovieController);
adminMovieRouter.delete('/:id', requirePermission('movies.delete'), deleteMovieController);
adminMovieRouter.patch('/:id/publish', requirePermission('movies.publish'), publishMovieController);
adminMovieRouter.patch('/:id/feature', requirePermission('movies.feature'), featureMovieController);
adminMovieRouter.post('/:id/media/:kind', requirePermission('movies.upload'), uploadMovieMediaController);
adminMovieRouter.post('/:id/subtitles', requirePermission('movies.upload'), uploadSubtitleController);
adminMovieRouter.delete('/:id/subtitles/:subtitleId', requirePermission('movies.upload'), deleteSubtitleController);

streamRouter.head('/:id', authenticate, streamMetadataController);
streamRouter.get('/:id', authenticate, streamMovieController);
downloadRouter.get('/:id', authenticate, downloadMovieController);
