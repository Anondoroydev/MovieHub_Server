import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { Upload } from '@aws-sdk/lib-storage';
import { env } from '../config/env.ts';
import { createStorageClient } from '../config/storage.ts';
import { ApiError } from '../utils/ApiError.ts';

let client: S3Client | undefined;
const storage = (): S3Client => {
  client ??= createStorageClient();
  return client;
};
const bucket = (): string => {
  if (!env.S3_BUCKET) throw new ApiError(503, 'Object storage is not configured.', 'storage_unavailable');
  return env.S3_BUCKET;
};

const put = async (key: string, body: Buffer | Readable, contentType: string): Promise<void> => {
  if (Buffer.isBuffer(body)) {
    await storage().send(new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'private, max-age=300',
    }));
    return;
  }
  await new Upload({
    client: storage(),
    params: {
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'private, max-age=300',
    },
  }).done();
};

export const uploadBuffer = async (key: string, body: Buffer, contentType: string): Promise<void> => {
  await put(key, body, contentType);
};

export const uploadFile = async (key: string, path: string, contentType: string): Promise<void> => {
  await put(key, createReadStream(path), contentType);
};

export const deleteObject = async (key: string | null | undefined): Promise<void> => {
  if (!key) return;
  await storage().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
};

export const createSignedReadUrl = async (key: string | null, ttlSeconds = env.S3_SIGNED_URL_TTL_SECONDS): Promise<string | null> => {
  if (!key) return null;
  return getSignedUrl(storage(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: ttlSeconds });
};

export const getStorageClient = storage;
export const getStorageBucket = bucket;

type StoredMediaFields = {
  posterKey?: string | null;
  thumbnailKey?: string | null;
  trailerKey?: string | null;
  videoKey?: string | null;
};

export const omitPrivateMediaKeys = <T extends StoredMediaFields>(record: T): Omit<T, keyof StoredMediaFields> => {
  const safeRecord = { ...record } as T & Partial<StoredMediaFields>;
  delete safeRecord.posterKey;
  delete safeRecord.thumbnailKey;
  delete safeRecord.trailerKey;
  delete safeRecord.videoKey;
  return safeRecord as Omit<T, keyof StoredMediaFields>;
};
