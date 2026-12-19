import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@peoplecore/shared';
import { env } from '../config/env';
import { UnauthorizedError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: Role;
  employeeId: string | null;
  departmentId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: AuthenticatedUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
  employeeId: string | null;
  departmentId: string | null;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }
    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        employee: { select: { id: true, departmentId: true, employmentStatus: true } },
      },
    });

    if (!user || !user.isActive || user.employee?.employmentStatus === 'TERMINATED') {
      throw new UnauthorizedError('Account is inactive or access has been revoked');
    }

    req.user = {
      userId: user.id,
      email: user.email,
      role: user.role as Role,
      employeeId: user.employee?.id ?? null,
      departmentId: user.employee?.departmentId ?? null,
    };

    next();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      next(err);
      return;
    }
    next(new UnauthorizedError('Invalid or expired access token'));
  }
}
