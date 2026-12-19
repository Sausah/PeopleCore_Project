import { NextFunction, Request, Response } from 'express';
import { PermissionKey, Role, hasPermission } from '@peoplecore/shared';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError(`Role ${req.user.role} is not permitted for this operation`));
      return;
    }
    next();
  };
}

export function requirePermission(permission: PermissionKey) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!hasPermission(req.user.role, permission)) {
      next(new ForbiddenError(`Missing permission ${permission}`));
      return;
    }
    next();
  };
}

export async function canAccessEmployeeRecord(
  actor: NonNullable<Request['user']>,
  targetEmployeeId: string
): Promise<boolean> {
  if (actor.role === 'ADMIN' || actor.role === 'HR_OFFICER' || actor.role === 'PAYROLL_SPECIALIST') {
    return true;
  }
  if (actor.employeeId === targetEmployeeId) {
    return true;
  }
  if (actor.role === 'MANAGER' && actor.employeeId) {
    const report = await prisma.employee.findFirst({
      where: { id: targetEmployeeId, managerId: actor.employeeId },
      select: { id: true },
    });
    return Boolean(report);
  }
  return false;
}
