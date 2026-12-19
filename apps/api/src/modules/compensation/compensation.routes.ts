import { Router, Request, Response, NextFunction } from 'express';
import { createSalaryComponentSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const compensationRouter = Router();

compensationRouter.use(authenticate);

compensationRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const canReadAll = ['ADMIN', 'PAYROLL_SPECIALIST', 'HR_OFFICER'].includes(req.user!.role);
    const requestedEmployeeId =
      typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;

    if (!canReadAll) {
      if (requestedEmployeeId && requestedEmployeeId !== req.user!.employeeId) {
        throw new ForbiddenError('You may only view your own compensation components');
      }
      if (!req.user!.employeeId) {
        res.json({ data: [] });
        return;
      }
    }

    const where = canReadAll
      ? requestedEmployeeId
        ? { employeeId: requestedEmployeeId }
        : {}
      : { employeeId: req.user!.employeeId! };

    const components = await prisma.salaryComponent.findMany({
      where,
      orderBy: [{ employeeId: 'asc' }, { effectiveFrom: 'desc' }],
      include: {
        employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
      },
    });

    res.json({ data: components });
  } catch (err) {
    next(err);
  }
});

compensationRouter.post(
  '/',
  requirePermission('COMPENSATION_WRITE'),
  validateBody(createSalaryComponentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = await prisma.salaryComponent.create({
        data: {
          employeeId: req.body.employeeId,
          type: req.body.type,
          name: req.body.name,
          amount: req.body.amount.toFixed(2),
          isRecurring: req.body.isRecurring,
          effectiveFrom: new Date(`${req.body.effectiveFrom}T00:00:00.000Z`),
        },
        include: {
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
        },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'SALARY_COMPONENT_CREATED',
        resourceType: 'SalaryComponent',
        resourceId: created.id,
        metadata: { employeeId: created.employeeId, type: created.type },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  }
);
