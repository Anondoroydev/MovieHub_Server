import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import { movieListQuerySchema } from '../modules/movies/movie.validation.ts';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyMediaFileSignature } from '../services/file-validation.service.ts';

let app: Express;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/moviehub';
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-long-enough-123';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-that-is-long-enough-456';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.PUBLIC_API_URL = 'http://localhost:5000';
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  const module = await import('../app.ts');
  app = module.createApp();
});

describe('HTTP foundation', () => {
  it('serves the liveness endpoint without requiring a database connection', async () => {
    const response = await request(app).get('/health/live');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('returns a consistent error response for unknown API routes', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error).toMatchObject({ code: 'not_found' });
  });

  it('serves the OpenAPI definition', async () => {
    const response = await request(app).get('/docs/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ openapi: '3.1.0', info: { title: 'MovieHub API' } });
  });
});

describe('TMDB catalog proxy', () => {
  it('only accepts allowlisted GET routes and query parameters', async () => {
    const invalidPath = await request(app).get('/api/tmdb/configuration');
    expect(invalidPath.status).toBe(404);
    expect(invalidPath.body.error.code).toBe('not_found');

    const invalidQuery = await request(app).get('/api/tmdb/trending/movie/day?api_key=client-supplied');
    expect(invalidQuery.status).toBe(400);
    expect(invalidQuery.body.error.code).toBe('invalid_tmdb_query');

    const nonGet = await request(app).post('/api/tmdb/trending/movie/day');
    expect(nonGet.status).toBe(405);
  });

  it('returns an explicit configuration error for an allowed route when credentials are absent', async () => {
    const response = await request(app).get('/api/tmdb/trending/movie/day');
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('tmdb_not_configured');
  });
});

describe('movie catalog query validation', () => {
  it('applies safe paging and sorting defaults', () => {
    expect(movieListQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 20, sort: 'latest' });
  });

  it('rejects invalid pagination and sort values', () => {
    expect(movieListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(movieListQuerySchema.safeParse({ sort: 'random' }).success).toBe(false);
  });
});

describe('uploaded media validation', () => {
  it('rejects a file whose content signature does not match the declared type', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'moviehub-test-'));
    const path = join(directory, 'fake-image');
    try {
      await writeFile(path, 'not a JPEG file');
      await expect(verifyMediaFileSignature(path, 'image/jpeg')).rejects.toMatchObject({
        code: 'media_signature_mismatch',
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe('API error handling', () => {
  it('returns structured JSON errors instead of Express stack-trace HTML', async () => {
    const [{ errorHandler }, { ApiError }] = await Promise.all([
      import('../middlewares/error.middleware.ts'),
      import('../utils/ApiError.ts'),
    ]);
    const errorApp = express();
    errorApp.get('/failure', (_req, _res, next) => next(new ApiError(503, 'Database unavailable.', 'database_unavailable')));
    errorApp.use(errorHandler);

    const response = await request(errorApp).get('/failure');
    expect(response.status).toBe(503);
    expect(response.body.error).toEqual({ code: 'database_unavailable', message: 'Database unavailable.' });
  });
});
