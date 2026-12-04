import cors from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { pinoHttp } from 'pino-http';
import { openApiDocument } from './config/openapi.ts';
import { corsOptions } from './config/cors.ts';
import { env } from './config/env.ts';
import { apiRateLimiter, tmdbRateLimiter } from './middlewares/rate-limit.middleware.ts';
import { errorHandler } from './middlewares/error.middleware.ts';
import { notFoundHandler } from './middlewares/not-found.middleware.ts';
import { apiRouter } from './routes/index.ts';
import { tmdbRouter } from './modules/tmdb/tmdb.routes.ts';
import { logger } from './utils/logger.ts';

export const createApp = (): express.Express => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);

  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(pinoHttp({ logger }));

  app.get('/health/live', (_req, res) => res.status(200).json({ status: 'ok' }));
  app.get('/docs/openapi.json', (_req, res) => res.json(openApiDocument));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use('/api/tmdb', tmdbRateLimiter, tmdbRouter);
  app.use('/api/v1', apiRateLimiter, apiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};

export default createApp();
