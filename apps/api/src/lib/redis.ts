import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { env } from '../config/env';
import { logger } from './logger';

let redisClient: Redis | null = null;
let jobsQueue: Queue | null = null;

export function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis connection error');
    });
  }
  return redisClient;
}

export function getJobsQueue(): Queue {
  if (!jobsQueue) {
    jobsQueue = new Queue('peoplecore-jobs', {
      connection: {
        url: env.REDIS_URL,
      },
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return jobsQueue;
}

export async function closeInfraConnections(): Promise<void> {
  if (jobsQueue) {
    await jobsQueue.close().catch(() => {});
    jobsQueue = null;
  }
  if (redisClient) {
    await redisClient.quit().catch(() => {});
    redisClient = null;
  }
}
