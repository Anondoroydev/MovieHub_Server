import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import multer from 'multer';
import { env } from '../config/env.ts';
import { ApiError } from '../utils/ApiError.ts';

const mediaTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']);

const diskStorage = multer.diskStorage({
  destination: tmpdir(),
  filename: (_req, _file, callback) => callback(null, randomUUID()),
});

const createUpload = (fileSize: number, allowedTypes: ReadonlySet<string>) => multer({
  storage: diskStorage,
  limits: { fileSize, files: 1, fields: 8 },
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      callback(new ApiError(400, 'Unsupported media file type.', 'unsupported_media_type'));
      return;
    }
    callback(null, true);
  },
});

export const mediaUpload = createUpload(env.MAX_UPLOAD_BYTES, mediaTypes);
export const subtitleUpload = createUpload(2 * 1024 * 1024, new Set(['text/vtt', 'application/x-subrip', 'text/plain']));
