import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database.ts';
import { authenticate } from '../../middlewares/auth.middleware.ts';
import { createSignedReadUrl, omitPrivateMediaKeys } from '../../services/storage.service.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { ApiError } from '../../utils/ApiError.ts';

const paramsSchema = z.object({ movieId: z.string().min(1).max(40) });
const updateSchema = z.object({
  positionSec: z.coerce.number().int().min(0).max(172_800),
  completed: z.boolean().default(false),
});
const userId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};

export const watchHistoryRouter = Router();
watchHistoryRouter.use(authenticate);
watchHistoryRouter.get('/', asyncHandler(async (req, res) => {
  const history = await prisma.watchHistory.findMany({
    where: { userId: userId(req), movie: { isPublished: true } },
    orderBy: { lastWatchedAt: 'desc' },
    take: 100,
    include: { movie: true },
  });
  const data = await Promise.all(history.map(async ({ movie, ...entry }) => {
    const [posterUrl, thumbnailUrl] = await Promise.all([
      createSignedReadUrl(movie.posterKey),
      createSignedReadUrl(movie.thumbnailKey),
    ]);
    return { ...entry, movie: { ...omitPrivateMediaKeys(movie), posterUrl, thumbnailUrl } };
  }));
  res.json({ data });
}));
watchHistoryRouter.put('/:movieId', asyncHandler(async (req, res) => {
  const { movieId } = paramsSchema.parse(req.params);
  const input = updateSchema.parse(req.body);
  const movie = await prisma.movie.findFirst({
    where: { id: movieId, isPublished: true },
    select: { id: true, durationSec: true },
  });
  if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  if (movie.durationSec !== null && input.positionSec > movie.durationSec) {
    throw new ApiError(400, 'Playback position exceeds the movie duration.', 'invalid_playback_position');
  }
  const entry = await prisma.watchHistory.upsert({
    where: { userId_movieId: { userId: userId(req), movieId } },
    create: {
      userId: userId(req),
      movieId,
      positionSec: input.positionSec,
      ...(input.completed ? { completedAt: new Date() } : {}),
    },
    update: {
      positionSec: input.positionSec,
      lastWatchedAt: new Date(),
      completedAt: input.completed ? new Date() : null,
    },
  });
  res.json({ data: entry });
}));
