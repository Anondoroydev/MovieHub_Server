import { Router } from 'express';
import { proxyTmdbRequest } from './tmdb.controller.ts';

export const tmdbRouter = Router();

tmdbRouter.use(proxyTmdbRequest);
