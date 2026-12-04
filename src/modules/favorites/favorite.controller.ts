import { z } from 'zod';
import { prisma } from '../../config/database.ts';
import { authenticate } from '../../middlewares/auth.middleware.ts';
import { createSignedReadUrl, omitPrivateMediaKeys } from '../../services/storage.service.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { Router } from 'express';

const movieIdSchema = z.object({ movieId: z.string().min(1).max(40) });
const userId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};

export const favoriteRouter = Router();
favoriteRouter.use(authenticate);
favoriteRouter.get('/', asyncHandler(async (req, res) => {
  const favorites = await prisma.favorite.findMany({
    where: { userId: userId(req), movie: { isPublished: true } },
    orderBy: { createdAt: 'desc' },
    include: { movie: { include: { genres: { include: { genre: true } }, categories: { include: { category: true } } } } },
  });
  const data = await Promise.all(favorites.map(async ({ movie, createdAt }) => {
    const [posterUrl, thumbnailUrl] = await Promise.all([
      createSignedReadUrl(movie.posterKey),
      createSignedReadUrl(movie.thumbnailKey),
    ]);
    return { ...omitPrivateMediaKeys(movie), posterUrl, thumbnailUrl, favoritedAt: createdAt };
  }));
  res.json({ data });
}));
favoriteRouter.post('/:movieId', asyncHandler(async (req, res) => {
  const { movieId } = movieIdSchema.parse(req.params);
  const movie = await prisma.movie.findFirst({ where: { id: movieId, isPublished: true }, select: { id: true } });
  if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  const favorite = await prisma.favorite.upsert({
    where: { userId_movieId: { userId: userId(req), movieId } },
    create: { userId: userId(req), movieId },
    update: {},
  });
  res.status(201).json({ data: favorite });
}));
favoriteRouter.delete('/:movieId', asyncHandler(async (req, res) => {
  const { movieId } = movieIdSchema.parse(req.params);
  await prisma.favorite.deleteMany({ where: { userId: userId(req), movieId } });
  res.status(204).end();
}));
