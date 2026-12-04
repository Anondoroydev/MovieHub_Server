import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';

const enabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (enabled && !testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL must be set when RUN_INTEGRATION_TESTS=true.');
}
const runDatabaseTests = enabled;

describe.skipIf(!runDatabaseTests)('database-backed API', () => {
  let app: Express;
  let prisma: typeof import('../../config/database.ts').prisma;
  let userId: string;
  let roleId: string;
  let movieId: string;
  let accessToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = testDatabaseUrl!;
    process.env.JWT_ACCESS_SECRET = 'integration-access-secret-with-enough-length';
    process.env.JWT_REFRESH_SECRET = 'integration-refresh-secret-with-enough-length';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.PUBLIC_API_URL = 'http://localhost:5000';
    process.env.CORS_ORIGINS = 'http://localhost:5173';

    const [database, appModule, tokenService] = await Promise.all([
      import('../../config/database.ts'),
      import('../../app.ts'),
      import('../../services/token.service.ts'),
    ]);
    prisma = database.prisma;
    app = appModule.createApp();

    const unique = randomUUID();
    const role = await prisma.role.create({
      data: { name: `it_${unique.replaceAll('-', '')}`, description: 'Temporary integration test role.' },
    });
    roleId = role.id;
    const user = await prisma.user.create({
      data: {
        email: `test-${unique}@example.invalid`,
        displayName: 'Integration Test User',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        roleId: role.id,
      },
    });
    userId = user.id;
    accessToken = await tokenService.createAccessToken(user.id);
    const movie = await prisma.movie.create({
      data: {
        title: `Integration Movie ${unique}`,
        slug: `integration-${unique}`,
        description: 'Temporary movie used by API integration tests.',
        language: 'en',
        isPublished: true,
        publishedAt: new Date(),
      },
    });
    movieId = movie.id;
  });

  afterAll(async () => {
    if (prisma && movieId) await prisma.movie.deleteMany({ where: { id: movieId } });
    if (prisma && userId) await prisma.user.deleteMany({ where: { id: userId } });
    if (prisma && roleId) await prisma.role.deleteMany({ where: { id: roleId } });
    if (prisma) await prisma.$disconnect();
  });

  it('returns published movies from the public catalog', async () => {
    const response = await request(app).get('/api/v1/movies');
    expect(response.status).toBe(200);
    expect(response.body.data.some((movie: { id: string }) => movie.id === movieId)).toBe(true);
  });

  it('authenticates active users and rejects their access after blocking', async () => {
    const profile = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(profile.status).toBe(200);
    expect(profile.body.data.id).toBe(userId);

    await prisma.user.update({ where: { id: userId }, data: { status: 'BLOCKED', blockedAt: new Date() } });
    const blocked = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(blocked.status).toBe(401);

    const { createOpaqueToken, hashSecret } = await import('../../services/token.service.ts');
    const verificationToken = createOpaqueToken();
    await prisma.emailVerificationToken.create({
      data: {
        userId,
        tokenHash: hashSecret(verificationToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const verification = await request(app).get('/api/v1/auth/verify-email').query({ token: verificationToken });
    expect(verification.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).status).toBe('BLOCKED');
  });
});
