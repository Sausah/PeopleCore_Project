import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Role, TaskStatus, WorkflowType } from '@prisma/client';
import { authenticate } from '../../middleware/auth';
import { canAccessEmployeeRecord, requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const workflowsRouter = Router();

workflowsRouter.use(authenticate);

workflowsRouter.get('/tasks', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workflowType =
      req.query.workflowType === 'ONBOARDING' || req.query.workflowType === 'OFFBOARDING'
        ? (req.query.workflowType as WorkflowType)
        : undefined;

    const where: Record<string, unknown> = {};
    if (workflowType) where.workflowType = workflowType;

    if (!['ADMIN', 'HR_OFFICER'].includes(req.user!.role)) {
      if (req.user!.role === 'MANAGER' && req.user!.employeeId) {
        const reports = await prisma.employee.findMany({
          where: { managerId: req.user!.employeeId },
          select: { id: true },
        });
        where.employeeId = { in: [req.user!.employeeId, ...reports.map((r) => r.id)] };
      } else if (req.user!.employeeId) {
        where.employeeId = req.user!.employeeId;
      }
    }

    const tasks = await prisma.workflowTask.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, employmentStatus: true } },
      },
    });

    res.json({ data: tasks });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.post(
  '/onboarding/:employeeId/init',
  requirePermission('WORKFLOWS_MANAGE'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = String(req.params.employeeId);
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (!emp) throw new NotFoundError('Employee not found');

      const tasks = await prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: employeeId },
          data: { employmentStatus: 'ONBOARDING' },
        });

        const templates: Array<{ title: string; assigneeRole: Role }> = [
          { title: 'Verify Identity & Signed Offer Contract', assigneeRole: 'HR_OFFICER' },
          { title: 'Provision Laptop, Email & RBAC Accounts', assigneeRole: 'ADMIN' },
          { title: 'Configure Payroll Tax & Bank Details (Mock)', assigneeRole: 'PAYROLL_SPECIALIST' },
          { title: 'Complete Security & Policy Orientation', assigneeRole: 'EMPLOYEE' },
        ];

        return Promise.all(
          templates.map((t) =>
            tx.workflowTask.create({
              data: {
                employeeId,
                workflowType: WorkflowType.ONBOARDING,
                title: t.title,
                assigneeRole: t.assigneeRole,
                status: TaskStatus.PENDING,
              },
            })
          )
        );
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'ONBOARDING_INITIALIZED',
        resourceType: 'Employee',
        resourceId: employeeId,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: tasks });
    } catch (err) {
      next(err);
    }
  }
);

workflowsRouter.post(
  '/offboarding/:employeeId/init',
  requirePermission('WORKFLOWS_MANAGE'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = String(req.params.employeeId);
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (!emp) throw new NotFoundError('Employee not found');

      const tasks = await prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: employeeId },
          data: { employmentStatus: 'OFFBOARDING' },
        });

        const templates: Array<{ title: string; assigneeRole: Role }> = [
          { title: 'Conduct Exit Interview & Knowledge Transfer', assigneeRole: 'HR_OFFICER' },
          { title: 'Collect Hardware & Revoke SSO/API Tokens', assigneeRole: 'ADMIN' },
          { title: 'Calculate Final Settlement & Accrued Leave', assigneeRole: 'PAYROLL_SPECIALIST' },
        ];

        return Promise.all(
          templates.map((t) =>
            tx.workflowTask.create({
              data: {
                employeeId,
                workflowType: WorkflowType.OFFBOARDING,
                title: t.title,
                assigneeRole: t.assigneeRole,
                status: TaskStatus.PENDING,
              },
            })
          )
        );
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'OFFBOARDING_INITIALIZED',
        resourceType: 'Employee',
        resourceId: employeeId,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: tasks });
    } catch (err) {
      next(err);
    }
  }
);

const updateTaskSchema = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
});

workflowsRouter.patch(
  '/tasks/:taskId',
  validateBody(updateTaskSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const task = await prisma.workflowTask.findUnique({
        where: { id: String(req.params.taskId) },
      });
      if (!task) throw new NotFoundError('Workflow task not found');

      const allowed =
        ['ADMIN', 'HR_OFFICER'].includes(req.user!.role) ||
        (await canAccessEmployeeRecord(req.user!, task.employeeId));
      if (!allowed) throw new ForbiddenError('Not permitted to update this task');

      const updated = await prisma.workflowTask.update({
        where: { id: task.id },
        data: {
          status: req.body.status,
          completedAt: req.body.status === 'COMPLETED' ? new Date() : null,
        },
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

workflowsRouter.post(
  '/offboarding/:employeeId/finalize',
  requirePermission('WORKFLOWS_MANAGE'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = String(req.params.employeeId);
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (!emp) throw new NotFoundError('Employee not found');

      const result = await prisma.$transaction(async (tx) => {
        const updatedEmp = await tx.employee.update({
          where: { id: employeeId },
          data: {
            employmentStatus: 'TERMINATED',
            terminationDate: new Date(),
          },
        });
        await tx.user.update({
          where: { id: emp.userId },
          data: { isActive: false },
        });
        await tx.refreshToken.updateMany({
          where: { userId: emp.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.workflowTask.updateMany({
          where: { employeeId, workflowType: WorkflowType.OFFBOARDING, status: { not: 'COMPLETED' } },
          data: { status: TaskStatus.COMPLETED, completedAt: new Date() },
        });
        return updatedEmp;
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'OFFBOARDING_FINALIZED',
        resourceType: 'Employee',
        resourceId: employeeId,
        metadata: { accessRevoked: true },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);
