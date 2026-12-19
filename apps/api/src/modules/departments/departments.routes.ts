import { Router, Request, Response, NextFunction } from 'express';
import { createDepartmentSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const departmentsRouter = Router();

departmentsRouter.use(authenticate);

departmentsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const departments = await prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { employees: true } },
      },
    });
    res.json({ data: departments });
  } catch (err) {
    next(err);
  }
});

departmentsRouter.post(
  '/',
  requirePermission('DEPARTMENTS_WRITE'),
  validateBody(createDepartmentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dept = await prisma.department.create({
        data: {
          name: req.body.name,
          code: req.body.code.toUpperCase(),
          description: req.body.description,
          managerId: req.body.managerId ?? null,
        },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'DEPARTMENT_CREATED',
        resourceType: 'Department',
        resourceId: dept.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: dept });
    } catch (err) {
      next(err);
    }
  }
);

departmentsRouter.get('/org-chart', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const employees = await prisma.employee.findMany({
      where: { employmentStatus: { not: 'TERMINATED' } },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        managerId: true,
        department: { select: { name: true, code: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });

    interface OrgNode {
      id: string;
      employeeCode: string;
      name: string;
      jobTitle: string;
      department: string;
      managerId: string | null;
      children: OrgNode[];
    }

    const nodeMap = new Map<string, OrgNode>();
    for (const e of employees) {
      nodeMap.set(e.id, {
        id: e.id,
        employeeCode: e.employeeCode,
        name: `${e.firstName} ${e.lastName}`,
        jobTitle: e.jobTitle,
        department: e.department.name,
        managerId: e.managerId,
        children: [],
      });
    }

    const roots: OrgNode[] = [];
    for (const node of nodeMap.values()) {
      if (node.managerId && nodeMap.has(node.managerId)) {
        nodeMap.get(node.managerId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    res.json({ data: roots });
  } catch (err) {
    next(err);
  }
});
