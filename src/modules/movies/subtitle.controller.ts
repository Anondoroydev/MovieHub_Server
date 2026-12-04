import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { z } from 'zod';
import { prisma } from '../../config/database.ts';
import { subtitleUpload } from '../../middlewares/upload.middleware.ts';
import { uploadBuffer, deleteObject, createSignedReadUrl } from '../../services/storage.service.ts';
import { readValidatedSubtitle } from '../../services/file-validation.service.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { movieIdSchema } from './movie.validation.ts';

const subtitleInputSchema = z.object({
  language: z.string().trim().min(2).max(40),
  label: z.string().trim().min(1).max(80),
  format: z.enum(['vtt', 'srt']),
  isDefault: z.preprocess((value) => value === true || value === 'true', z.boolean()).default(false),
});
const subtitleParamsSchema = z.object({ id: z.string().min(1).max(40), subtitleId: z.string().min(1).max(40) });
const actorId = (req: Express.Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};

export const uploadSubtitleController = [
  subtitleUpload.single('file'),
  asyncHandler(async (req, res) => {
    const { id: movieId } = movieIdSchema.parse(req.params);
    const input = subtitleInputSchema.parse(req.body);
    const file = req.file;
    if (!file) throw new ApiError(400, 'A subtitle file is required in the `file` field.', 'file_required');
    let uploadedKey: string | undefined;
    let persisted = false;
    try {
      const movie = await prisma.movie.findUnique({ where: { id: movieId }, select: { id: true } });
      if (!movie) throw new ApiError(404, 'Movie not found.', 'movie_not_found');
      const expectedMime = input.format === 'vtt'
        ? file.mimetype === 'text/vtt'
        : file.mimetype === 'application/x-subrip' || file.mimetype === 'text/plain';
      if (!expectedMime) throw new ApiError(400, 'Subtitle file MIME type does not match its selected format.', 'unsupported_subtitle_type');
      const text = await readValidatedSubtitle(file.path, input.format);
      const key = `movies/${movieId}/subtitles/${randomUUID()}.${input.format}`;
      uploadedKey = key;
      await uploadBuffer(key, Buffer.from(text, 'utf8'), input.format === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8');
      const subtitle = await prisma.$transaction(async (tx) => {
        if (input.isDefault) {
          await tx.subtitle.updateMany({ where: { movieId }, data: { isDefault: false } });
        }
        const created = await tx.subtitle.create({
          data: {
            movieId,
            language: input.language,
            label: input.label,
            format: input.format,
            storageKey: key,
            isDefault: input.isDefault,
          },
          select: { id: true, language: true, label: true, format: true, isDefault: true, storageKey: true },
        });
        await tx.auditLog.create({
          data: { actorId: actorId(req), action: 'admin.movie.subtitle.create', entityType: 'movie', entityId: movieId },
        });
        return created;
      });
      persisted = true;
      const { storageKey, ...safeSubtitle } = subtitle;
      res.status(201).json({ data: { ...safeSubtitle, url: await createSignedReadUrl(storageKey) } });
    } catch (error) {
      if (uploadedKey && !persisted) {
        try {
          await deleteObject(uploadedKey);
        } catch (cleanupError) {
          throw new ApiError(502, 'Subtitle upload failed and its temporary media object could not be removed.', 'subtitle_cleanup_failed', {
            cause: cleanupError instanceof Error ? cleanupError.message : 'unknown',
          });
        }
      }
      throw error;
    } finally {
      await unlink(file.path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }),
];

export const deleteSubtitleController = asyncHandler(async (req, res) => {
  const { id: movieId, subtitleId } = subtitleParamsSchema.parse(req.params);
  const subtitle = await prisma.subtitle.findFirst({ where: { id: subtitleId, movieId } });
  if (!subtitle) throw new ApiError(404, 'Subtitle not found.', 'subtitle_not_found');
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: { actorId: actorId(req), action: 'admin.movie.subtitle.delete', entityType: 'movie', entityId: movieId },
    });
    await tx.subtitle.delete({ where: { id: subtitleId } });
  });
  await deleteObject(subtitle.storageKey);
  res.status(204).end();
});
