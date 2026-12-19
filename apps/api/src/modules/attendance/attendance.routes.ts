import { Router, Request, Response, NextFunction } from 'express';
import { clockInSchema, clockOutSchema, createShiftSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

export const attendanceRouter = Router();

attendanceRouter.use(authenticate);

export function computeAttendanceDurations(
  clockIn: Date,
  clockOut: Date,
  standardMinutes: number,
  shiftIsOvernight: boolean
): { workedMinutes: number; overtimeMinutes: number; isOvernight: boolean } {
  const diffMs = clockOut.getTime() - clockIn.getTime();
  if (diffMs <= 0) {
    throw new BadRequestError('Clock-out timestamp must be strictly after clock-in');
  }
  const workedMinutes = Math.round(diffMs / 60000);
  const overtimeMinutes = Math.max(0, workedMinutes - standardMinutes);
  const crossesMidnight =
    clockIn.getUTCFullYear() !== clockOut.getUTCFullYear() ||
    clockIn.getUTCMonth() !== clockOut.getUTCMonth() ||
    clockIn.getUTCDate() !== clockOut.getUTCDate();

  return {
    workedMinutes,
    overtimeMinutes,
    isOvernight: shiftIsOvernight || crossesMidnight,
  };
}

attendanceRouter.get('/shifts', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const shifts = await prisma.shift.findMany({ orderBy: { code: 'asc' } });
    res.json({ data: shifts });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post(
  '/shifts',
  requirePermission('SHIFTS_WRITE'),
  validateBody(createShiftSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const shift = await prisma.shift.create({
        data: {
          name: req.body.name,
          code: req.body.code.toUpperCase(),
          startTime: req.body.startTime,
          endTime: req.body.endTime,
          isOvernight: req.body.isOvernight,
          standardMinutes: req.body.standardMinutes,
        },
      });
      res.status(201).json({ data: shift });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.get('/attendance', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where: Record<string, unknown> = {};
    if (['ADMIN', 'HR_OFFICER'].includes(req.user!.role)) {
      if (typeof req.query.employeeId === 'string') {
        where.employeeId = req.query.employeeId;
      }
    } else if (req.user!.role === 'MANAGER' && req.user!.employeeId) {
      const reports = await prisma.employee.findMany({
        where: { managerId: req.user!.employeeId },
        select: { id: true },
      });
      where.employeeId = { in: [req.user!.employeeId, ...reports.map((r) => r.id)] };
    } else if (req.user!.employeeId) {
      where.employeeId = req.user!.employeeId;
    }

    const records = await prisma.attendanceRecord.findMany({
      where,
      orderBy: { clockIn: 'desc' },
      take: 100,
      include: {
        shift: true,
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      },
    });
    res.json({ data: records });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post(
  '/attendance/clock-in',
  validateBody(clockInSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = req.user!.employeeId;
      if (!employeeId) throw new BadRequestError('No linked employee profile found');

      const shift = await prisma.shift.findUnique({ where: { id: req.body.shiftId } });
      if (!shift) throw new NotFoundError('Shift not found');

      const openSession = await prisma.attendanceRecord.findFirst({
        where: { employeeId, clockOut: null },
      });
      if (openSession) {
        throw new ConflictError('You already have an active clock-in session');
      }

      const clockIn = req.body.clockInAt ? new Date(req.body.clockInAt) : new Date();
      const record = await prisma.attendanceRecord.create({
        data: {
          employeeId,
          shiftId: shift.id,
          clockIn,
          isOvernight: shift.isOvernight,
          notes: req.body.notes,
        },
        include: { shift: true },
      });

      res.status(201).json({ data: record });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  '/attendance/clock-out',
  validateBody(clockOutSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = req.user!.employeeId;
      if (!employeeId) throw new BadRequestError('No linked employee profile found');

      const openRecord = req.body.attendanceId
        ? await prisma.attendanceRecord.findFirst({
            where: { id: req.body.attendanceId, employeeId, clockOut: null },
            include: { shift: true },
          })
        : await prisma.attendanceRecord.findFirst({
            where: { employeeId, clockOut: null },
            orderBy: { clockIn: 'desc' },
            include: { shift: true },
          });

      if (!openRecord) {
        throw new NotFoundError('No open clock-in session found');
      }

      const clockOut = req.body.clockOutAt ? new Date(req.body.clockOutAt) : new Date();
      const calc = computeAttendanceDurations(
        openRecord.clockIn,
        clockOut,
        openRecord.shift.standardMinutes,
        openRecord.shift.isOvernight
      );

      const updated = await prisma.attendanceRecord.update({
        where: { id: openRecord.id },
        data: {
          clockOut,
          workedMinutes: calc.workedMinutes,
          overtimeMinutes: calc.overtimeMinutes,
          isOvernight: calc.isOvernight,
          notes: req.body.notes ?? openRecord.notes,
        },
        include: { shift: true },
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);
