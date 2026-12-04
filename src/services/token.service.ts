import { createHmac, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../config/env.ts';
import { ApiError } from '../utils/ApiError.ts';

const issuer = 'moviehub-api';
const audience = 'moviehub-client';
const encoder = new TextEncoder();
const accessKey = encoder.encode(env.JWT_ACCESS_SECRET);

export const hashSecret = (value: string): string =>
  createHmac('sha256', env.JWT_REFRESH_SECRET).update(value).digest('hex');

export const createOpaqueToken = (): string => randomBytes(48).toString('base64url');

export const createAccessToken = async (userId: string): Promise<string> =>
  new SignJWT({ tokenType: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(accessKey);

export const verifyAccessToken = async (token: string): Promise<string> => {
  try {
    const { payload } = await jwtVerify(token, accessKey, { issuer, audience });
    if (payload.tokenType !== 'access' || !payload.sub) throw new Error('Invalid access claims.');
    return payload.sub;
  } catch {
    throw new ApiError(401, 'Your session has expired. Sign in again.', 'invalid_access_token');
  }
};

export const refreshTokenExpiry = (): Date =>
  new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
