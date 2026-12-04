import { createServer } from 'node:http';
import { env } from './config/env.ts';
import { prisma } from './config/database.ts';
import { createApp } from './app.ts';
import { logger } from './utils/logger.ts';

const server = createServer(createApp());
server.requestTimeout = env.REQUEST_TIMEOUT_MS;

const shutdown = async (signal: string): Promise<void> => {
  logger.info({ signal }, 'Shutting down MovieHub API');
  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'HTTP server failed to close cleanly');
      process.exitCode = 1;
    }
    await prisma.$disconnect();
  });
};

server.on('error', (error) => {
  logger.fatal({ err: error }, 'MovieHub API failed to start');
  process.exitCode = 1;
});

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, 'MovieHub API listening');
});

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
