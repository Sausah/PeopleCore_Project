import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { createEmployeeSchema, updateEmployeeSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { canAccessEmployeeRecord, requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const employeesRouter = Router();

employeesRouter.use(authenticate);

employeesRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const departmentId =
      typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : undefined;
    const status =
      typeof req.query.status === 'string' ? req.query.status.trim() : undefined;

    const where: Record<string, unknown> = {};
    if (departmentId) where.departmentId = departmentId;
    if (status) where.employmentStatus = status;
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
        { jobTitle: { contains: search, mode: 'insensitive' } },
      ];
    }

    const canSeeContactDetails = ['ADMIN', 'HR_OFFICER', 'PAYROLL_SPECIALIST'].includes(
      req.user!.role
    );

    const employees = await prisma.employee.findMany({
      where,
      orderBy: { employeeCode: 'asc' },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        employmentStatus: true,
        location: true,
        departmentId: true,
        managerId: true,
        hireDate: true,
        phone: canSeeContactDetails,
        department: { select: { id: true, name: true, code: true } },
        manager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
        user: { select: { id: true, email: true, role: true, isActive: true } },
      },
    });

    res.json({ data: employees });
  } catch (err) {
    next(err);
  }
});

employeesRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const employeeId = String(req.params.id);
    const allowed = await canAccessEmployeeRecord(req.user!, employeeId);
    if (!allowed) {
      throw new ForbiddenError('You are not authorized to view this employee profile');
    }

    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        department: true,
        manager: { select: { id: true, firstName: true, lastName: true, jobTitle: true } },
        directReports: { select: { id: true, firstName: true, lastName: true, jobTitle: true } },
        user: { select: { id: true, email: true, role: true, isActive: true } },
      },
    });

    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    res.json({ data: employee });
  } catch (err) {
    next(err);
  }
});

employeesRouter.post(
  '/',
  requirePermission('EMPLOYEES_WRITE'),
  validateBody(createEmployeeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body;
      const defaultPwd = process.env.DEMO_USER_PASSWORD || 'PeopleCore@Demo2026!';
      const passwordHash = await bcrypt.hash(defaultPwd, 10);

      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: body.email.toLowerCase(),
            passwordHash,
            role: body.role,
            isActive: true,
          },
        });

        const employee = await tx.employee.create({
          data: {
            userId: user.id,
            employeeCode: body.employeeCode,
            firstName: body.firstName,
            lastName: body.lastName,
            departmentId: body.departmentId,
            managerId: body.managerId || null,
            jobTitle: body.jobTitle,
            phone: body.phone || null,
            location: body.location || null,
            hireDate: new Date(body.hireDate),
            employmentStatus: 'ONBOARDING',
          },
          include: {
            department: true,
            user: { select: { id: true, email: true, role: true, isActive: true } },
          },
        });

        const leaveTypes = await tx.leaveType.findMany();
        const year = new Date().getUTCFullYear();
        for (const lt of leaveTypes) {
          await tx.leaveBalance.create({
            data: {
              employeeId: employee.id,
              leaveTypeId: lt.id,
              year,
              allocated: lt.annualQuota,
              used: '0.00',
            },
          });
        }

        if (typeof body.baseSalary === 'number' && body.baseSalary > 0) {
          await tx.salaryComponent.create({
            data: {
              employeeId: employee.id,
              type: 'BASE_SALARY',
              name: 'Monthly Base Salary',
              amount: body.baseSalary.toFixed(2),
              isRecurring: true,
              effectiveFrom: new Date(body.hireDate),
            },
          });
        }

        return employee;
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'EMPLOYEE_CREATED',
        resourceType: 'Employee',
        resourceId: created.id,
        metadata: { employeeCode: created.employeeCode },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  }
);

employeesRouter.patch(
  '/:id',
  validateBody(updateEmployeeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetId = String(req.params.id);
      const isHRAdmin = ['ADMIN', 'HR_OFFICER'].includes(req.user!.role);
      const isSelf = req.user!.employeeId === targetId;

      if (!isHRAdmin && !isSelf) {
        throw new ForbiddenError('Not permitted to update this employee');
      }

      const data = isHRAdmin
        ? {
            firstName: req.body.firstName,
            lastName: req.body.lastName,
            departmentId: req.body.departmentId,
            managerId: req.body.managerId,
            jobTitle: req.body.jobTitle,
            phone: req.body.phone,
            location: req.body.location,
          }
        : {
            phone: req.body.phone,
            location: req.body.location,
          };

      const updated = await prisma.employee.update({
        where: { id: targetId },
        data,
        include: { department: true },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'EMPLOYEE_UPDATED',
        resourceType: 'Employee',
        resourceId: updated.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);
