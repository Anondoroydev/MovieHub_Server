import { unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { getStorageBucket, getStorageClient, uploadFile, deleteObject, createSignedReadUrl } from '../../services/storage.service.ts';
import { mediaUpload } from '../../middlewares/upload.middleware.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { logger } from '../../utils/logger.ts';
import { prisma } from '../../config/database.ts';
import { verifyMediaFileSignature } from '../../services/file-validation.service.ts';
import {
  createMovie,
  deleteMovie,
  getAdminMovie,
  getMovieBySlug,
  listAdminMovies,
  listMovies,
  setMovieState,
  updateMovie,
} from './movie.service.ts';
import {
  movieCreateSchema,
  movieIdSchema,
  movieListQuerySchema,
  movieSlugSchema,
  movieStateSchema,
  movieUpdateSchema,
} from './movie.validation.ts';

const mediaKindSchema = z.enum(['poster', 'thumbnail', 'trailer', 'video']);
const actorId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};
const mediaTypes: Record<z.infer<typeof mediaKindSchema>, ReadonlySet<string>> = {
  poster: new Set(['image/jpeg', 'image/png', 'image/webp']),
  thumbnail: new Set(['image/jpeg', 'image/png', 'image/webp']),
  trailer: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
  video: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
};
const mediaExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const mediaField = {
  poster: 'posterKey',
  thumbnail: 'thumbnailKey',
  trailer: 'trailerKey',
  video: 'videoKey',
} as const;

export const listMoviesController = asyncHandler(async (req, res) => {
  const query = movieListQuerySchema.parse(req.query);
  res.json(await listMovies(query, true));
});
export const latestMoviesController = asyncHandler(async (req, res) => {
  const query = movieListQuerySchema.parse({ ...req.query, sort: 'latest' });
  res.json(await listMovies(query, true));
});
export const popularMoviesController = asyncHandler(async (req, res) => {
  const query = movieListQuerySchema.parse({ ...req.query, sort: 'popular' });
  res.json(await listMovies(query, true));
});
export const featuredMoviesController = asyncHandler(async (req, res) => {
  const query = movieListQuerySchema.parse({ ...req.query, featured: 'true' });
  res.json(await listMovies(query, true));
});
export const getMovieController = asyncHandler(async (req, res) => {
  const { slug } = movieSlugSchema.parse(req.params);
  res.json({ data: await getMovieBySlug(slug) });
});
export const listAdminMoviesController = asyncHandler(async (req, res) => {
  res.json(await listAdminMovies(movieListQuerySchema.parse(req.query)));
});
export const getAdminMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  res.json({ data: await getAdminMovie(id) });
});
export const createMovieController = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await createMovie(actorId(req), movieCreateSchema.parse(req.body)) });
});
export const updateMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  res.json({ data: await updateMovie(actorId(req), id, movieUpdateSchema.parse(req.body)) });
});
export const deleteMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  await deleteMovie(actorId(req), id);
  res.status(204).end();
});
export const publishMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  const { enabled } = movieStateSchema.parse(req.body);
  res.json({ data: await setMovieState(actorId(req), id, 'publish', enabled) });
});
export const featureMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  const { enabled } = movieStateSchema.parse(req.body);
  res.json({ data: await setMovieState(actorId(req), id, 'feature', enabled) });
});

export const uploadMovieMediaController = [
  mediaUpload.single('file'),
  asyncHandler(async (req, res) => {
    const { id } = movieIdSchema.parse(req.params);
    const kind = mediaKindSchema.parse(req.params.kind);
    const file = req.file;
    if (!file) throw new ApiError(400, 'A media file is required in the `file` field.', 'file_required');
    try {
      if (!mediaTypes[kind].has(file.mimetype)) {
        throw new ApiError(400, `The ${kind} field does not accept this media type.`, 'unsupported_media_type');
      }
      await verifyMediaFileSignature(file.path, file.mimetype);
      const current = await prisma.movie.findUnique({
        where: { id },
        select: { posterKey: true, thumbnailKey: true, trailerKey: true, videoKey: true },
      });
      if (!current) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
      const previousKey = current[mediaField[kind]];
      const key = `movies/${id}/${kind}/${randomUUID()}.${mediaExtensions[file.mimetype]}`;
      await uploadFile(key, file.path, file.mimetype);
      try {
        await prisma.movie.update({ where: { id }, data: { [mediaField[kind]]: key } });
      } catch (error) {
        try {
          await deleteObject(key);
        } catch (cleanupError) {
          logger.error({ err: cleanupError, movieId: id, key }, 'Failed to clean up media upload after database update failure');
        }
        throw error;
      }
      if (previousKey) await deleteObject(previousKey);
      await prisma.auditLog.create({
        data: { actorId: actorId(req), action: `admin.movie.media.${kind}.replace`, entityType: 'movie', entityId: id },
      });
      res.status(201).json({ data: { kind, url: await createSignedReadUrl(key) } });
    } finally {
      await unlink(file.path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }),
];

export const streamMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  const range = req.headers.range;
  if (range && (!/^bytes=\d*-\d*$/.test(range) || range === 'bytes=-')) {
    throw new ApiError(416, 'Only a single valid byte range is supported.', 'invalid_range');
  }
  const movie = await prisma.movie.findFirst({
    where: { id, isPublished: true },
    select: { id: true, slug: true, videoKey: true },
  });
  if (!movie?.videoKey) throw new ApiError(404, 'Movie stream not found.', 'movie_stream_not_found');
  let object;
  try {
    object = await getStorageClient().send(new GetObjectCommand({
      Bucket: getStorageBucket(),
      Key: movie.videoKey,
      ...(range ? { Range: range } : {}),
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'InvalidRange') {
      throw new ApiError(416, 'The requested byte range is not satisfiable.', 'range_not_satisfiable');
    }
    throw error;
  }
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', object.ContentType ?? 'application/octet-stream');
  if (object.ContentLength !== undefined) res.setHeader('Content-Length', String(object.ContentLength));
  if (object.ContentRange) res.setHeader('Content-Range', object.ContentRange);
  res.status(object.ContentRange ? 206 : 200);
  if (!(object.Body instanceof Readable)) throw new ApiError(502, 'Object storage returned an unsupported media stream.', 'invalid_storage_response');
  await pipeline(object.Body, res);
});

export const streamMetadataController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  const movie = await prisma.movie.findFirst({
    where: { id, isPublished: true },
    select: { videoKey: true },
  });
  if (!movie?.videoKey) throw new ApiError(404, 'Movie stream not found.', 'movie_stream_not_found');
  const object = await getStorageClient().send(new HeadObjectCommand({ Bucket: getStorageBucket(), Key: movie.videoKey }));
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  if (object.ContentType) res.setHeader('Content-Type', object.ContentType);
  if (object.ContentLength !== undefined) res.setHeader('Content-Length', String(object.ContentLength));
  res.status(200).end();
});

export const downloadMovieController = asyncHandler(async (req, res) => {
  const { id } = movieIdSchema.parse(req.params);
  const movie = await prisma.movie.findFirst({
    where: { id, isPublished: true, downloadable: true },
    select: { id: true, slug: true, videoKey: true },
  });
  if (!movie?.videoKey) throw new ApiError(404, 'Download is not available for this movie.', 'download_unavailable');
  const object = await getStorageClient().send(new GetObjectCommand({ Bucket: getStorageBucket(), Key: movie.videoKey }));
  await prisma.downloadLog.create({ data: { movieId: id, userId: actorId(req) } });
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', object.ContentType ?? 'application/octet-stream');
  const extension = object.ContentType === 'video/webm' ? 'webm' : object.ContentType === 'video/quicktime' ? 'mov' : 'mp4';
  res.setHeader('Content-Disposition', `attachment; filename="${movie.slug}.${extension}"`);
  if (object.ContentLength !== undefined) res.setHeader('Content-Length', String(object.ContentLength));
  if (!(object.Body instanceof Readable)) throw new ApiError(502, 'Object storage returned an unsupported media stream.', 'invalid_storage_response');
  await pipeline(object.Body, res);
});
