import { S3Client } from '@aws-sdk/client-s3';
import { env } from './env.ts';
import { ApiError } from '../utils/ApiError.ts';

export const createStorageClient = (): S3Client => {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    throw new ApiError(503, 'Object storage is not configured.', 'storage_unavailable');
  }
  return new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  });
};
