import rateLimit from 'express-rate-limit';
import { env } from '../config/env.ts';

export const apiRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.NODE_ENV === 'test' ? 10_000 : 240,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'rate_limit_exceeded',
      message: 'Too many requests. Try again shortly.',
    },
  },
});

export const tmdbRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.NODE_ENV === 'test' ? 10_000 : 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'tmdb_rate_limit_exceeded',
      message: 'Too many catalog requests. Try again shortly.',
    },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === 'test' ? 10_000 : 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'auth_rate_limit_exceeded',
      message: 'Too many authentication attempts. Try again later.',
    },
  },
});
