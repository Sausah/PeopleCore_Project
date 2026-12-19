import { Router, Request, Response, NextFunction } from 'express';
import { createLeaveRequestSchema, leaveDecisionSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const leavesRouter = Router();

leavesRouter.use(authenticate);

function calculateInclusiveDays(start: Date, end: Date): number {
  const msPerDay = 86400000;
  const diff = Math.round((end.getTime() - start.getTime()) / msPerDay);
  if (diff < 0) throw new BadRequestError('End date must be on or after start date');
  return diff + 1;
}

leavesRouter.get('/types', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const types = await prisma.leaveType.findMany({ orderBy: { name: 'asc' } });
    res.json({ data: types });
  } catch (err) {
    next(err);
  }
});

leavesRouter.get('/balances', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where: Record<string, unknown> = {};
    if (['ADMIN', 'HR_OFFICER'].includes(req.user!.role)) {
      if (typeof req.query.employeeId === 'string') where.employeeId = req.query.employeeId;
    } else if (req.user!.role === 'MANAGER' && req.user!.employeeId) {
      const reports = await prisma.employee.findMany({
        where: { managerId: req.user!.employeeId },
        select: { id: true },
      });
      where.employeeId = { in: [req.user!.employeeId, ...reports.map((r) => r.id)] };
    } else if (req.user!.employeeId) {
      where.employeeId = req.user!.employeeId;
    }

    const balances = await prisma.leaveBalance.findMany({
      where,
      include: {
        leaveType: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      },
      orderBy: [{ employeeId: 'asc' }],
    });
    res.json({ data: balances });
  } catch (err) {
    next(err);
  }
});

leavesRouter.get('/requests', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where: Record<string, unknown> = {};
    if (['ADMIN', 'HR_OFFICER'].includes(req.user!.role)) {
      if (typeof req.query.employeeId === 'string') where.employeeId = req.query.employeeId;
    } else if (req.user!.role === 'MANAGER' && req.user!.employeeId) {
      const reports = await prisma.employee.findMany({
        where: { managerId: req.user!.employeeId },
        select: { id: true },
      });
      where.employeeId = { in: [req.user!.employeeId, ...reports.map((r) => r.id)] };
    } else if (req.user!.employeeId) {
      where.employeeId = req.user!.employeeId;
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        leaveType: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      },
    });
    res.json({ data: requests });
  } catch (err) {
    next(err);
  }
});

leavesRouter.post(
  '/requests',
  validateBody(createLeaveRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = req.user!.employeeId;
      if (!employeeId) throw new BadRequestError('No linked employee profile found');

      const startDate = new Date(`${req.body.startDate}T00:00:00.000Z`);
      const endDate = new Date(`${req.body.endDate}T00:00:00.000Z`);
      const totalDays = calculateInclusiveDays(startDate, endDate);

      const leaveType = await prisma.leaveType.findUnique({ where: { id: req.body.leaveTypeId } });
      if (!leaveType) throw new NotFoundError('Leave type not found');

      // Overlap check against PENDING or APPROVED requests
      const overlapping = await prisma.leaveRequest.findFirst({
        where: {
          employeeId,
          status: { in: ['PENDING', 'APPROVED'] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlapping) {
        throw new ConflictError(
          `Leave request overlaps with an existing ${overlapping.status.toLowerCase()} leave request (${overlapping.startDate.toISOString().slice(0, 10)} to ${overlapping.endDate.toISOString().slice(0, 10)})`
        );
      }

      const year = startDate.getUTCFullYear();
      const balance = await prisma.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: { employeeId, leaveTypeId: leaveType.id, year },
        },
      });

      if (balance) {
        const remaining = Number(balance.allocated) - Number(balance.used);
        if (totalDays > remaining) {
          throw new BadRequestError(
            `Insufficient leave balance: requested ${totalDays} days, available ${remaining} days`
          );
        }
      }

      const created = await prisma.leaveRequest.create({
        data: {
          employeeId,
          leaveTypeId: leaveType.id,
          startDate,
          endDate,
          totalDays: totalDays.toFixed(2),
          reason: req.body.reason,
          status: 'PENDING',
        },
        include: { leaveType: true },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'LEAVE_REQUEST_CREATED',
        resourceType: 'LeaveRequest',
        resourceId: created.id,
        metadata: { totalDays, leaveType: leaveType.code },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  }
);

leavesRouter.post(
  '/requests/:id/decision',
  requirePermission('LEAVES_APPROVE'),
  validateBody(leaveDecisionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const requestId = String(req.params.id);
      const decision = req.body.status;

      const leaveReq = await prisma.leaveRequest.findUnique({
        where: { id: requestId },
        include: { employee: true, leaveType: true },
      });
      if (!leaveReq) throw new NotFoundError('Leave request not found');
      if (leaveReq.status !== 'PENDING') {
        throw new ConflictError(`Leave request has already been ${leaveReq.status.toLowerCase()}`);
      }

      if (req.user!.role === 'MANAGER') {
        if (leaveReq.employee.managerId !== req.user!.employeeId) {
          throw new ForbiddenError('Managers may only decide leave requests for direct reports');
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (decision === 'APPROVED') {
          const year = leaveReq.startDate.getUTCFullYear();
          const bal = await tx.leaveBalance.findUnique({
            where: {
              employeeId_leaveTypeId_year: {
                employeeId: leaveReq.employeeId,
                leaveTypeId: leaveReq.leaveTypeId,
                year,
              },
            },
          });
          if (bal) {
            const remaining = Number(bal.allocated) - Number(bal.used);
            if (Number(leaveReq.totalDays) > remaining) {
              throw new BadRequestError('Insufficient leave balance at approval time');
            }
            await tx.leaveBalance.update({
              where: { id: bal.id },
              data: { used: (Number(bal.used) + Number(leaveReq.totalDays)).toFixed(2) },
            });
          }
        }

        return tx.leaveRequest.update({
          where: { id: leaveReq.id },
          data: {
            status: decision,
            reviewedById: req.user!.userId,
            reviewNote: req.body.comment ?? null,
            reviewedAt: new Date(),
          },
          include: { leaveType: true, employee: true },
        });
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: `LEAVE_REQUEST_${decision}`,
        resourceType: 'LeaveRequest',
        resourceId: updated.id,
        metadata: { employeeId: updated.employeeId, totalDays: Number(updated.totalDays) },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);
