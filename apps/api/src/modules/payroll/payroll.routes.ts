import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { createPayrollPeriodSchema, runPayrollSchema } from '@peoplecore/shared';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { getJobsQueue } from '../../lib/redis';
import { recordAuditLog } from '../audit/audit.service';

export const payrollRouter = Router();

payrollRouter.use(authenticate);

payrollRouter.get(
  '/payroll/periods',
  requirePermission('ANALYTICS_READ'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const periods = await prisma.payrollPeriod.findMany({
        orderBy: { startDate: 'desc' },
        include: {
          runs: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });
      res.json({ data: periods });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/payroll/periods',
  requirePermission('PAYROLL_RUN'),
  validateBody(createPayrollPeriodSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const startDate = new Date(`${req.body.startDate}T00:00:00.000Z`);
      const endDate = new Date(`${req.body.endDate}T00:00:00.000Z`);
      if (endDate <= startDate) {
        throw new BadRequestError('Payroll period end date must be after start date');
      }

      const period = await prisma.payrollPeriod.create({
        data: {
          name: req.body.name,
          startDate,
          endDate,
          status: 'OPEN',
        },
      });

      res.status(201).json({ data: period });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.get(
  '/payroll/runs',
  requirePermission('PAYSLIPS_READ_ALL'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const runs = await prisma.payrollRun.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          payrollPeriod: true,
          _count: { select: { payslips: true } },
        },
      });
      res.json({ data: runs });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/payroll/runs',
  requirePermission('PAYROLL_RUN'),
  validateBody(runPayrollSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { payrollPeriodId, roundingMode } = req.body;
      const idempotencyKey =
        req.body.idempotencyKey || `period:${payrollPeriodId}:${roundingMode}`;

      // 1. Idempotency replay check
      const existingByKey = await prisma.payrollRun.findUnique({
        where: { idempotencyKey },
        include: { payslips: true, payrollPeriod: true },
      });
      if (existingByKey) {
        res.json({ data: existingByKey, idempotentReplay: true });
        return;
      }

      const period = await prisma.payrollPeriod.findUnique({
        where: { id: payrollPeriodId },
        include: { runs: true },
      });
      if (!period) throw new NotFoundError('Payroll period not found');
      if (period.status === 'LOCKED') {
        throw new ConflictError('Payroll period is already locked and finalized');
      }

      const existingPayslipCount = await prisma.payslip.count({
        where: { payrollPeriodId: period.id },
      });
      if (existingPayslipCount > 0) {
        throw new ConflictError(
          'Payroll entries already exist for this period; duplicate runs are blocked.'
        );
      }

      // 2. Gather active employees, salary components, overtime & unpaid leave in period
      const employees = await prisma.employee.findMany({
        where: { employmentStatus: { in: ['ACTIVE', 'ONBOARDING'] } },
        include: {
          salaryComponents: {
            where: { effectiveFrom: { lte: period.endDate } },
          },
          attendance: {
            where: {
              clockIn: { gte: period.startDate, lte: period.endDate },
            },
          },
          leaveRequests: {
            where: {
              status: 'APPROVED',
              startDate: { lte: period.endDate },
              endDate: { gte: period.startDate },
            },
            include: { leaveType: true },
          },
        },
      });

      const batchItems = employees.map((emp) => {
        let basic = 0;
        let allowances = 0;
        let bonuses = 0;
        let deductions = 0;

        for (const comp of emp.salaryComponents) {
          const val = Number(comp.amount);
          if (comp.type === 'BASE_SALARY') basic += val;
          else if (comp.type === 'ALLOWANCE') allowances += val;
          else if (comp.type === 'BONUS') bonuses += val;
          else if (comp.type === 'DEDUCTION') deductions += val;
        }

        const overtimeMinutes = emp.attendance.reduce((s, a) => s + a.overtimeMinutes, 0);
        const unpaidLeaveDays = emp.leaveRequests
          .filter((lr) => !lr.leaveType.isPaid)
          .reduce((s, lr) => s + Number(lr.totalDays), 0);

        return {
          employee_id: emp.id,
          employee_code: emp.employeeCode,
          basic_salary: basic.toFixed(2),
          allowances: allowances.toFixed(2),
          bonuses: bonuses.toFixed(2),
          deductions: deductions.toFixed(2),
          overtime_minutes: overtimeMinutes,
          unpaid_leave_days: unpaidLeaveDays.toFixed(2),
          working_days_in_period: 22,
        };
      });

      // 3. Call Python Decimal Payroll Service
      let calcResponse: {
        period_id: string;
        employee_count: number;
        total_gross: string;
        total_net: string;
        results: Array<{
          employee_id: string;
          basic_salary: string;
          allowances: string;
          bonuses: string;
          overtime_pay: string;
          unpaid_leave_deduction: string;
          deductions: string;
          gross_pay: string;
          net_pay: string;
          breakdown: Record<string, string>;
        }>;
      };

      try {
        const resp = await fetch(`${env.PAYROLL_SERVICE_URL}/calculate-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
          },
          body: JSON.stringify({
            period_id: period.id,
            rounding_mode: roundingMode,
            decimal_places: 2,
            items: batchItems,
          }),
          signal: AbortSignal.timeout(10000),
        });

        if (!resp.ok) {
          throw new Error(`Payroll service returned HTTP ${resp.status}`);
        }
        calcResponse = await resp.json();
      } catch (err) {
        throw new ServiceUnavailableError(
          `Payroll calculation engine unavailable: ${(err as Error).message}`
        );
      }

      // 4. Persist PayrollRun + Payslips inside a single atomic DB transaction
      const createdRun = await prisma.$transaction(async (tx) => {
        const run = await tx.payrollRun.create({
          data: {
            payrollPeriodId: period.id,
            idempotencyKey,
            status: 'PENDING_APPROVAL',
            roundingMode,
            totalGross: calcResponse.total_gross,
            totalNet: calcResponse.total_net,
            employeeCount: calcResponse.employee_count,
            createdById: req.user!.userId,
          },
        });

        for (const item of calcResponse.results) {
          await tx.payslip.create({
            data: {
              payrollRunId: run.id,
              payrollPeriodId: period.id,
              employeeId: item.employee_id,
              basicSalary: item.basic_salary,
              allowances: item.allowances,
              bonuses: item.bonuses,
              overtimePay: item.overtime_pay,
              unpaidLeaveDeduction: item.unpaid_leave_deduction,
              deductions: item.deductions,
              grossPay: item.gross_pay,
              netPay: item.net_pay,
              breakdown: item.breakdown,
            },
          });
        }

        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: 'PROCESSING' },
        });

        return tx.payrollRun.findUniqueOrThrow({
          where: { id: run.id },
          include: { payslips: true, payrollPeriod: true },
        });
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'PAYROLL_RUN_CREATED',
        resourceType: 'PayrollRun',
        resourceId: createdRun.id,
        metadata: {
          periodId: period.id,
          totalNet: calcResponse.total_net,
          employeeCount: calcResponse.employee_count,
        },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: createdRun });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/payroll/runs/:id/approve',
  requirePermission('PAYROLL_APPROVE'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const run = await prisma.payrollRun.findUnique({ where: { id: String(req.params.id) } });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status === 'APPROVED') {
        res.json({ data: run, alreadyApproved: true });
        return;
      }

      const approved = await prisma.$transaction(async (tx) => {
        const updatedRun = await tx.payrollRun.update({
          where: { id: run.id },
          data: {
            status: 'APPROVED',
            approvedById: req.user!.userId,
            approvedAt: new Date(),
          },
          include: { payrollPeriod: true },
        });

        await tx.payrollPeriod.update({
          where: { id: run.payrollPeriodId },
          data: { status: 'LOCKED' },
        });

        return updatedRun;
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'PAYROLL_RUN_APPROVED',
        resourceType: 'PayrollRun',
        resourceId: approved.id,
        metadata: { periodId: approved.payrollPeriodId },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ data: approved });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/payroll/runs/:id/export-mock',
  requirePermission('PAYROLL_APPROVE'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const run = await prisma.payrollRun.findUnique({
        where: { id: String(req.params.id) },
        include: {
          payslips: {
            include: {
              employee: { select: { employeeCode: true, firstName: true, lastName: true } },
            },
          },
          payrollPeriod: true,
        },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== 'APPROVED') {
        throw new ConflictError(
          'Human approval is required before generating mock payroll disbursement export'
        );
      }

      const exportRows = run.payslips.map((p) => ({
        employeeCode: p.employee.employeeCode,
        employeeName: `${p.employee.firstName} ${p.employee.lastName}`,
        netPay: p.netPay.toString(),
        mockAccountRef: `MOCK-IBAN-${p.employee.employeeCode}`,
      }));

      const csvHeader = 'employeeCode,employeeName,netPay,mockAccountRef';
      const csvLines = exportRows.map(
        (r) => `${r.employeeCode},"${r.employeeName}",${r.netPay},${r.mockAccountRef}`
      );
      const csvContent = [csvHeader, ...csvLines].join('\n');

      let queuedJobId: string | null = null;
      try {
        const queue = getJobsQueue();
        const job = await queue.add('payroll-mock-export', {
          payrollRunId: run.id,
          requestedBy: req.user!.userId,
          checksum: crypto.createHash('sha256').update(csvContent).digest('hex'),
        });
        queuedJobId = job.id ?? null;
      } catch {
        // Queue dispatch is best-effort if Redis is temporarily unavailable; mock payload still returns cleanly
      }

      const mockPath = `mock-exports/payroll-${run.id}.csv`;
      await prisma.payrollRun.update({
        where: { id: run.id },
        data: { mockExportPath: mockPath },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'PAYROLL_MOCK_EXPORT_GENERATED',
        resourceType: 'PayrollRun',
        resourceId: run.id,
        metadata: { mockPath, queuedJobId, note: 'Synthetic mock export only - no real bank transfer' },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({
        data: {
          payrollRunId: run.id,
          mockExportPath: mockPath,
          queuedJobId,
          disclaimer: 'SYNTHETIC MOCK EXPORT ONLY - NO REAL BANK TRANSFER',
          csv: csvContent,
          rows: exportRows,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.get('/payslips', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const canReadAll = ['ADMIN', 'PAYROLL_SPECIALIST'].includes(req.user!.role);
    const where = canReadAll
      ? typeof req.query.employeeId === 'string'
        ? { employeeId: req.query.employeeId }
        : {}
      : { employeeId: req.user!.employeeId || '__none__' };

    const payslips = await prisma.payslip.findMany({
      where,
      orderBy: { generatedAt: 'desc' },
      include: {
        payrollPeriod: true,
        payrollRun: { select: { id: true, status: true, approvedAt: true } },
        employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
      },
    });
    res.json({ data: payslips });
  } catch (err) {
    next(err);
  }
});
