import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId;

  if (err instanceof ZodError || (err instanceof Error && err.name === 'ZodError')) {
    const zErr = err as ZodError;
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: typeof zErr.flatten === 'function' ? zErr.flatten() : zErr.issues,
        requestId,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: {
          code: 'DUPLICATE_CONFLICT',
          message: 'A record with the same unique identifier already exists.',
          requestId,
        },
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Referenced record was not found.',
          requestId,
        },
      });
      return;
    }
    logger.error({ err: err.message, code: err.code, requestId }, 'Database error');
    res.status(503).json({
      error: {
        code: 'DATABASE_ERROR',
        message: 'A database operation failed. Please try again.',
        requestId,
      },
    });
    return;
  }

  logger.error({ err, requestId }, 'Unhandled server error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred.',
      requestId,
    },
  });
}
