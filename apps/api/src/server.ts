import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { closeInfraConnections } from './lib/redis';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'PeopleCore API server listening');
});

async function gracefulShutdown(signal: string) {
  logger.info({ signal }, 'Shutting down PeopleCore API server...');
  server.close(async () => {
    await closeInfraConnections();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
