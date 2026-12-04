import type { ErrorRequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.ts';
import { logger } from '../utils/logger.ts';

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    logger.error({ err: error }, 'API response stream failed after headers were sent');
    return next(error);
  }
  let apiError = error instanceof ApiError ? error : null;

  if (error instanceof ZodError) {
    apiError = new ApiError(
      400,
      'Request validation failed.',
      'validation_error',
      error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    );
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') apiError = new ApiError(409, 'A record with these values already exists.', 'conflict');
    else if (error.code === 'P2025') apiError = new ApiError(404, 'The requested record was not found.', 'not_found');
    else if (error.code === 'P2024') apiError = new ApiError(503, 'Database service is temporarily unavailable.', 'database_unavailable');
  } else if (error instanceof Error && error.name === 'PrismaClientInitializationError') {
    apiError = new ApiError(503, 'Database service is unavailable. Check the database connection.', 'database_unavailable');
  } else if (error instanceof multer.MulterError) {
    apiError = error.code === 'LIMIT_FILE_SIZE'
      ? new ApiError(413, 'Uploaded file exceeds the configured size limit.', 'file_too_large')
      : new ApiError(400, 'Invalid upload request.', 'invalid_upload');
  }

  const statusCode = apiError?.statusCode ?? 500;
  if (statusCode >= 500) logger.error({ err: error }, 'API request failed');

  res.status(statusCode).json({
    error: {
      code: apiError?.code ?? 'internal_error',
      message: apiError?.message ?? 'The request could not be completed.',
      ...(apiError?.details ? { details: apiError.details } : {}),
    },
  });
};
