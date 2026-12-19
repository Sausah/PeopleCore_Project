import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { getRedis } from './lib/redis';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { employeesRouter } from './modules/employees/employees.routes';
import { departmentsRouter } from './modules/departments/departments.routes';
import { workflowsRouter } from './modules/workflows/workflows.routes';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { leavesRouter } from './modules/leaves/leaves.routes';
import { compensationRouter } from './modules/compensation/compensation.routes';
import { payrollRouter } from './modules/payroll/payroll.routes';
import { reviewsRouter } from './modules/reviews/reviews.routes';
import { documentsRouter } from './modules/documents/documents.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { aiRouter } from './modules/ai/ai.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);

  app.use(
    '/api/v1/auth/login',
    rateLimit({
      windowMs: 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'peoplecore-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/v1/ready', async (_req, res) => {
    let dbOk = false;
    let redisOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }
    try {
      const redis = getRedis();
      if (redis.status === 'wait') await redis.connect();
      const pong = await redis.ping();
      redisOk = pong === 'PONG';
    } catch {
      redisOk = false;
    }

    const status = dbOk ? 200 : 503;
    res.status(status).json({
      status: dbOk ? 'ready' : 'degraded',
      checks: { database: dbOk, redis: redisOk },
    });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/employees', employeesRouter);
  app.use('/api/v1/departments', departmentsRouter);
  app.use('/api/v1/workflows', workflowsRouter);
  app.use('/api/v1', attendanceRouter);
  app.use('/api/v1/leaves', leavesRouter);
  app.use('/api/v1/compensation', compensationRouter);
  app.use('/api/v1', payrollRouter);
  app.use('/api/v1/reviews', reviewsRouter);
  app.use('/api/v1/documents', documentsRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/audit-logs', auditRouter);
  app.use('/api/v1/settings', settingsRouter);
  app.use('/api/v1/ai', aiRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
  });

  app.use(errorHandler);
  return app;
}
