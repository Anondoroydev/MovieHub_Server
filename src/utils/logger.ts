import pino from 'pino';
import { env } from '../config/env.ts';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["set-cookie"]',
      'password',
      'passwordHash',
      'token',
      'tokenHash',
      'refreshToken',
      'accessToken',
    ],
    censor: '[REDACTED]',
  },
});
