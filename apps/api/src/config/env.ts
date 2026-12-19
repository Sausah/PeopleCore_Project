import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    'postgresql://peoplecore:peoplecore_dev_password_change_me@localhost:5432/peoplecore_db?schema=public';
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 4000),
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://peoplecore:peoplecore_dev_password_change_me@localhost:5432/peoplecore_db?schema=public',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:3000',
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET || 'dev-only-access-secret-replace-in-prod-min-32-chars',
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-replace-in-prod-min-32-chars',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_DAYS: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7),
  PAYROLL_SERVICE_URL: process.env.PAYROLL_SERVICE_URL || 'http://localhost:8001',
  ANALYTICS_SERVICE_URL: process.env.ANALYTICS_SERVICE_URL || 'http://localhost:8002',
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://localhost:8003',
  INTERNAL_SERVICE_TOKEN:
    process.env.INTERNAL_SERVICE_TOKEN || 'dev-only-internal-service-token-replace-in-prod',
  AI_ENABLED: process.env.AI_ENABLED !== 'false',
};
