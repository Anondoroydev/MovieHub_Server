import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { fetchTmdbResource } from '../../services/tmdb.service.ts';
import { isAllowedTmdbPath, serializeTmdbQuery } from './tmdb.validation.ts';

export const proxyTmdbRequest = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (req.method !== 'GET') {
    throw new ApiError(405, 'Only GET requests are supported.', 'method_not_allowed');
  }

  const path = req.path.replace(/^\/+|\/+$/g, '');
  if (!isAllowedTmdbPath(path)) {
    throw new ApiError(404, 'TMDB endpoint not found.', 'not_found');
  }

  const query = serializeTmdbQuery(req.query);
  const result = await fetchTmdbResource(path, query);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(result.status).json(result.body);
});
