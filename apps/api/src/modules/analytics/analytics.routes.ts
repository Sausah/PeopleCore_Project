import { Router, Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { ServiceUnavailableError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

export const analyticsRouter = Router();

analyticsRouter.use(authenticate);

analyticsRouter.get(
  '/overview',
  requirePermission('ANALYTICS_READ'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      try {
        const resp = await fetch(`${env.ANALYTICS_SERVICE_URL}/overview`, {
          headers: {
            'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
            'x-user-role': req.user!.role,
          },
          signal: AbortSignal.timeout(5000),
        });
        if (resp.ok) {
          const payload = await resp.json();
          res.json({ data: payload, source: 'python-analytics-service' });
          return;
        }
      } catch {
        // Fallback to direct Prisma read-only aggregation if Python analytics service is offline
      }

      if (req.query.strictUpstream === 'true') {
        throw new ServiceUnavailableError('Analytics microservice unreachable');
      }

      const [employeesByDept, statusCounts, leaveCounts, attAgg, payrollAgg] = await Promise.all([
        prisma.department.findMany({
          include: {
            _count: { select: { employees: true } },
          },
          orderBy: { name: 'asc' },
        }),
        prisma.employee.groupBy({
          by: ['employmentStatus'],
          _count: { _all: true },
        }),
        prisma.leaveRequest.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.attendanceRecord.aggregate({
          _count: { _all: true },
          _sum: { workedMinutes: true, overtimeMinutes: true },
        }),
        ['ADMIN', 'PAYROLL_SPECIALIST'].includes(req.user!.role)
          ? prisma.payrollRun.aggregate({
              where: { status: 'APPROVED' },
              _count: { _all: true },
              _sum: { totalGross: true, totalNet: true },
            })
          : Promise.resolve(null),
      ]);

      const statusBreakdown: Record<string, number> = {};
      for (const s of statusCounts) statusBreakdown[s.employmentStatus] = s._count._all;

      const leaveSummary: Record<string, number> = {};
      for (const l of leaveCounts) leaveSummary[l.status] = l._count._all;

      res.json({
        data: {
          totalHeadcount: Object.entries(statusBreakdown)
            .filter(([k]) => k !== 'TERMINATED')
            .reduce((sum, [, v]) => sum + v, 0),
          statusBreakdown,
          headcountByDepartment: employeesByDept.map((d) => ({
            department: d.name,
            headcount: d._count.employees,
          })),
          attendanceMetrics: {
            totalSessions: attAgg._count._all,
            totalWorkedHours: Number(((attAgg._sum.workedMinutes || 0) / 60).toFixed(2)),
            totalOvertimeHours: Number(((attAgg._sum.overtimeMinutes || 0) / 60).toFixed(2)),
          },
          leaveSummary,
          payrollSummary: payrollAgg
            ? {
                approvedRuns: payrollAgg._count._all,
                totalApprovedGross: (payrollAgg._sum.totalGross || 0).toString(),
                totalApprovedNet: (payrollAgg._sum.totalNet || 0).toString(),
              }
            : null,
          viewerRole: req.user!.role,
        },
        source: 'api-fallback',
      });
    } catch (err) {
      next(err);
    }
  }
);
