import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { createSignedReadUrl, deleteObject, omitPrivateMediaKeys } from '../../services/storage.service.ts';
import { writeAudit } from '../audit-logs/audit.service.ts';

const movieInclude = {
  genres: { include: { genre: { select: { id: true, name: true, slug: true } } } },
  categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
  subtitles: { select: { id: true, language: true, label: true, format: true, isDefault: true, storageKey: true } },
} satisfies Prisma.MovieInclude;

type MovieQuery = {
  page: number;
  pageSize: number;
  search?: string;
  genre?: string;
  category?: string;
  year?: number;
  language?: string;
  sort: 'latest' | 'oldest' | 'rating' | 'popular' | 'title';
  published?: 'true' | 'false';
  featured?: 'true' | 'false';
};
type MovieInput = {
  title?: string;
  slug?: string;
  description?: string;
  releaseYear?: number | null;
  durationSec?: number | null;
  language?: string;
  cast?: string[];
  director?: string | null;
  rating?: number;
  downloadable?: boolean;
  genreIds?: string[];
  categoryIds?: string[];
};

const slugify = (value: string): string => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 170);

const movieFilter = (query: MovieQuery, publicOnly: boolean): Prisma.MovieWhereInput => ({
  ...(publicOnly ? { isPublished: true } : query.published !== undefined ? { isPublished: query.published === 'true' } : {}),
  ...(query.featured !== undefined ? { isFeatured: query.featured === 'true' } : {}),
  ...(query.search ? { OR: [
    { title: { contains: query.search, mode: 'insensitive' } },
    { description: { contains: query.search, mode: 'insensitive' } },
    { cast: { has: query.search } },
  ] } : {}),
  ...(query.genre ? { genres: { some: { genre: { slug: query.genre } } } } : {}),
  ...(query.category ? { categories: { some: { category: { slug: query.category } } } } : {}),
  ...(query.year !== undefined ? { releaseYear: query.year } : {}),
  ...(query.language ? { language: { equals: query.language, mode: 'insensitive' } } : {}),
});

const orderByFor = (sort: MovieQuery['sort']): Prisma.MovieOrderByWithRelationInput[] => {
  if (sort === 'oldest') return [{ publishedAt: 'asc' }, { createdAt: 'asc' }];
  if (sort === 'rating') return [{ rating: 'desc' }, { publishedAt: 'desc' }];
  if (sort === 'popular') return [{ views: { _count: 'desc' } }, { publishedAt: 'desc' }];
  if (sort === 'title') return [{ title: 'asc' }];
  return [{ publishedAt: 'desc' }, { createdAt: 'desc' }];
};

const toPublicMovie = async <T extends {
  posterKey: string | null;
  thumbnailKey: string | null;
  trailerKey: string | null;
  videoKey?: string | null;
  genres: Array<{ genre: unknown }>;
  categories: Array<{ category: unknown }>;
  subtitles: Array<{ storageKey: string; id: string; language: string; label: string; format: string; isDefault: boolean }>;
}>(movie: T) => {
  const { posterKey, thumbnailKey, trailerKey } = movie;
  const [posterUrl, thumbnailUrl, trailerUrl, subtitles] = await Promise.all([
    createSignedReadUrl(posterKey),
    createSignedReadUrl(thumbnailKey),
    createSignedReadUrl(trailerKey),
    Promise.all(movie.subtitles.map(async (subtitle) => {
      const { storageKey, ...publicSubtitle } = subtitle;
      return { ...publicSubtitle, url: await createSignedReadUrl(storageKey) };
    })),
  ]);
  return { ...omitPrivateMediaKeys(movie), posterUrl, thumbnailUrl, trailerUrl, subtitles };
};

const verifyRelations = async (tx: Prisma.TransactionClient, genreIds: string[], categoryIds: string[]) => {
  const [genres, categories] = await Promise.all([
    tx.genre.count({ where: { id: { in: genreIds } } }),
    tx.category.count({ where: { id: { in: categoryIds } } }),
  ]);
  if (genres !== new Set(genreIds).size || categories !== new Set(categoryIds).size) {
    throw new ApiError(400, 'One or more genres or categories do not exist.', 'unknown_taxonomy');
  }
};

export const listMovies = async (query: MovieQuery, publicOnly = true) => {
  const where = movieFilter(query, publicOnly);
  const [total, movies] = await prisma.$transaction([
    prisma.movie.count({ where }),
    prisma.movie.findMany({
      where,
      include: movieInclude,
      orderBy: orderByFor(query.sort),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return {
    data: await Promise.all(movies.map(async (movie) => ({
      ...await toPublicMovie(movie),
      ...(!publicOnly ? { hasVideo: Boolean(movie.videoKey) } : {}),
    }))),
    pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) },
  };
};

export const getMovieBySlug = async (slug: string, userId?: string) => {
  const movie = await prisma.movie.findFirst({
    where: { slug, isPublished: true },
    include: movieInclude,
  });
  if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  await prisma.$transaction([
    prisma.movieView.create({ data: { movieId: movie.id, ...(userId ? { userId } : {}) } }),
    ...(userId ? [prisma.watchHistory.upsert({
      where: { userId_movieId: { userId, movieId: movie.id } },
      create: { userId, movieId: movie.id },
      update: { lastWatchedAt: new Date() },
    })] : []),
  ]);
  return toPublicMovie(movie);
};

export const listAdminMovies = (query: MovieQuery) => listMovies(query, false);

export const getAdminMovie = async (id: string) => {
  const movie = await prisma.movie.findUnique({ where: { id }, include: movieInclude });
  if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  const { videoKey, ...publicMovie } = movie;
  return { ...await toPublicMovie(publicMovie), hasVideo: Boolean(videoKey) };
};

export const createMovie = async (actorId: string, input: MovieInput) => {
  const slug = slugify(input.slug ?? input.title ?? '');
  if (!slug) throw new ApiError(400, 'Movie title must produce a valid slug.', 'invalid_slug');
  const movie = await prisma.$transaction(async (tx) => {
    await verifyRelations(tx, input.genreIds ?? [], input.categoryIds ?? []);
    return tx.movie.create({
      data: {
        title: input.title!,
        slug,
        description: input.description!,
        language: input.language!,
        ...(input.releaseYear !== undefined ? { releaseYear: input.releaseYear } : {}),
        ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
        ...(input.cast ? { cast: input.cast } : {}),
        ...(input.director !== undefined ? { director: input.director } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.downloadable !== undefined ? { downloadable: input.downloadable } : {}),
        createdById: actorId,
        genres: { create: [...new Set(input.genreIds ?? [])].map((genreId) => ({ genre: { connect: { id: genreId } } })) },
        categories: { create: [...new Set(input.categoryIds ?? [])].map((categoryId) => ({ category: { connect: { id: categoryId } } })) },
      },
      include: movieInclude,
    });
  });
  await writeAudit({ actorId, action: 'admin.movie.create', entityType: 'movie', entityId: movie.id });
  return getAdminMovie(movie.id);
};

export const updateMovie = async (actorId: string, id: string, input: MovieInput) => {
  const movie = await prisma.$transaction(async (tx) => {
    const current = await tx.movie.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
    await verifyRelations(tx, input.genreIds ?? [], input.categoryIds ?? []);
    if (input.genreIds !== undefined) await tx.movieGenre.deleteMany({ where: { movieId: id } });
    if (input.categoryIds !== undefined) await tx.movieCategory.deleteMany({ where: { movieId: id } });
    return tx.movie.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined ? { slug: slugify(input.slug) } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.releaseYear !== undefined ? { releaseYear: input.releaseYear } : {}),
        ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.cast !== undefined ? { cast: input.cast } : {}),
        ...(input.director !== undefined ? { director: input.director } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.downloadable !== undefined ? { downloadable: input.downloadable } : {}),
        ...(input.genreIds !== undefined ? { genres: { create: [...new Set(input.genreIds)].map((genreId) => ({ genre: { connect: { id: genreId } } })) } } : {}),
        ...(input.categoryIds !== undefined ? { categories: { create: [...new Set(input.categoryIds)].map((categoryId) => ({ category: { connect: { id: categoryId } } })) } } : {}),
      },
      include: movieInclude,
    });
  });
  await writeAudit({ actorId, action: 'admin.movie.update', entityType: 'movie', entityId: movie.id });
  return getAdminMovie(movie.id);
};

export const setMovieState = async (actorId: string, id: string, state: 'publish' | 'feature', enabled: boolean) => {
  const current = await prisma.movie.findUnique({ where: { id } });
  if (!current) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  if (state === 'publish' && enabled && !current.videoKey) {
    throw new ApiError(409, 'Upload a licensed video file before publishing this movie.', 'movie_video_required');
  }
  const movie = await prisma.movie.update({
    where: { id },
    data: state === 'publish'
      ? { isPublished: enabled, publishedAt: enabled ? (current.publishedAt ?? new Date()) : null }
      : { isFeatured: enabled },
  });
  await writeAudit({
    actorId,
    action: `admin.movie.${state}.${enabled ? 'enable' : 'disable'}`,
    entityType: 'movie',
    entityId: id,
  });
  return getAdminMovie(movie.id);
};

export const deleteMovie = async (actorId: string, id: string): Promise<void> => {
  const movie = await prisma.movie.findUnique({ where: { id }, include: { subtitles: { select: { storageKey: true } } } });
  if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({ data: { actorId, action: 'admin.movie.delete', entityType: 'movie', entityId: id } });
    await tx.movie.delete({ where: { id } });
  });
  const keys = [movie.posterKey, movie.thumbnailKey, movie.trailerKey, movie.videoKey, ...movie.subtitles.map(({ storageKey }) => storageKey)]
    .filter((key): key is string => Boolean(key));
  const results = await Promise.allSettled(keys.map((key) => deleteObject(key)));
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length) {
    throw new ApiError(502, 'Movie was deleted, but one or more private media objects could not be removed.', 'media_cleanup_failed', { failedCount: failed.length });
  }
};

