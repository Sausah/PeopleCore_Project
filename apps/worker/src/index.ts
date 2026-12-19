import dotenv from 'dotenv';
import path from 'path';
import { Job, Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import pino from 'pino';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });
const prisma = new PrismaClient();
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export async function processWorkerJob(job: Job): Promise<Record<string, unknown>> {
  logger.info({ jobId: job.id, name: job.name }, 'Processing PeopleCore background job');

  if (job.name === 'payroll-mock-export') {
    const { payrollRunId, checksum } = job.data as { payrollRunId: string; checksum: string };
    await prisma.auditLog.create({
      data: {
        action: 'WORKER_MOCK_EXPORT_COMPLETED',
        resourceType: 'PayrollRun',
        resourceId: payrollRunId,
        metadata: { checksum, jobId: job.id },
      },
    });
    return { status: 'exported', payrollRunId };
  }

  if (job.name === 'document-reindex') {
    const { documentId } = job.data as { documentId: string };
    return { status: 'indexed', documentId };
  }

  return { status: 'ignored', name: job.name };
}

export function startWorker(): Worker {
  const worker = new Worker('peoplecore-jobs', processWorkerJob, {
    connection: { url: REDIS_URL },
    concurrency: Number(process.env.WORKER_CONCURRENCY || 5),
  });

  worker.on('completed', (job) => {
    logger.info({ jobId: job.id, name: job.name }, 'Job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, name: job?.name, err: err.message }, 'Job failed');
  });

  const shutdown = async () => {
    logger.info('Shutting down BullMQ worker gracefully...');
    await worker.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return worker;
}

if (require.main === module) {
  startWorker();
}
