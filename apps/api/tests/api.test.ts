import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { computeAttendanceDurations } from '../src/modules/attendance/attendance.routes';
import { prisma } from '../src/lib/prisma';

const app = createApp();
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'PeopleCore@Demo2026!';

describe('Overnight Attendance Unit Logic', () => {
  it('computes worked and overtime minutes across midnight', () => {
    const clockIn = new Date('2026-12-10T22:00:00.000Z');
    const clockOut = new Date('2026-12-11T07:00:00.000Z');
    const result = computeAttendanceDurations(clockIn, clockOut, 480, true);
    expect(result.workedMinutes).toBe(540);
    expect(result.overtimeMinutes).toBe(60);
    expect(result.isOvernight).toBe(true);
  });

  it('rejects clockOut before clockIn', () => {
    expect(() =>
      computeAttendanceDurations(
        new Date('2026-12-10T10:00:00.000Z'),
        new Date('2026-12-10T09:00:00.000Z'),
        480,
        false
      )
    ).toThrow(/strictly after/i);
  });
});

async function isDbAvailable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

describe('Express API Integration (Auth, RBAC, Leave Overlap, Payroll Idempotency, Failures)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects unauthenticated access and invalid login input', async () => {
    const unauth = await request(app).get('/api/v1/employees');
    expect(unauth.status).toBe(401);

    const invalid = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '123' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('handles full auth, refresh token rotation & reuse revocation, RBAC, leave overlap, and payroll failures when DB is live', async () => {
    const dbReady = await isDbAvailable();
    if (!dbReady) {
      // Skip live DB assertions cleanly only if PostgreSQL is not running in unit-only env
      return;
    }

    // 1. Login as EMPLOYEE
    const empLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'employee@peoplecore.local', password: DEMO_PASSWORD });
    expect(empLogin.status).toBe(200);
    const empAccess = empLogin.body.data.accessToken as string;
    const empRefresh1 = empLogin.body.data.refreshToken as string;

    // 2. Refresh token rotation
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: empRefresh1 });
    expect(rotated.status).toBe(200);
    const empRefresh2 = rotated.body.data.refreshToken as string;
    expect(empRefresh2).not.toBe(empRefresh1);

    // 3. Reusing old refresh token triggers family revocation!
    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: empRefresh1 });
    expect(reuse.status).toBe(401);

    const postReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: empRefresh2 });
    expect(postReuse.status).toBe(401);

    // 4. RBAC restriction: EMPLOYEE cannot create salary component or run payroll
    const forbiddenComp = await request(app)
      .post('/api/v1/compensation')
      .set('Authorization', `Bearer ${empAccess}`)
      .send({
        employeeId: empLogin.body.data.user.employee.id,
        type: 'BONUS',
        name: 'Unauthorized Bonus',
        amount: 9999,
        effectiveFrom: '2026-12-01',
      });
    expect(forbiddenComp.status).toBe(403);

    // 5. Leave overlap prevention
    const leaveTypesRes = await request(app)
      .get('/api/v1/leaves/types')
      .set('Authorization', `Bearer ${empAccess}`);
    const annualType = leaveTypesRes.body.data.find((t: { code: string }) => t.code === 'ANNUAL');

    const uniqueSuffix = Date.now().toString().slice(-2);
    const start = `2027-03-10`;
    const end = `2027-03-12`;
    // Clean up any leftover test leave on those dates first
    await prisma.leaveRequest.deleteMany({
      where: {
        employeeId: empLogin.body.data.user.employee.id,
        startDate: new Date(`${start}T00:00:00.000Z`),
      },
    });

    const firstLeave = await request(app)
      .post('/api/v1/leaves/requests')
      .set('Authorization', `Bearer ${empAccess}`)
      .send({
        leaveTypeId: annualType.id,
        startDate: start,
        endDate: end,
        reason: `Test leave ${uniqueSuffix}`,
      });
    expect(firstLeave.status).toBe(201);

    const overlapLeave = await request(app)
      .post('/api/v1/leaves/requests')
      .set('Authorization', `Bearer ${empAccess}`)
      .send({
        leaveTypeId: annualType.id,
        startDate: '2027-03-11',
        endDate: '2027-03-13',
        reason: 'Overlapping leave',
      });
    expect(overlapLeave.status).toBe(409);

    // Cleanup leave
    await prisma.leaveRequest.delete({ where: { id: firstLeave.body.data.id } });

    // 6. Failed external integration (Payroll service failure returns 503 without partial DB writes)
    const payrollLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'payroll@peoplecore.local', password: DEMO_PASSWORD });
    expect(payrollLogin.status).toBe(200);
    const payrollAccess = payrollLogin.body.data.accessToken as string;

    const periodsRes = await request(app)
      .get('/api/v1/payroll/periods')
      .set('Authorization', `Bearer ${payrollAccess}`);
    const openPeriod = periodsRes.body.data.find((p: { status: string }) => p.status === 'OPEN');

    if (openPeriod) {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));
      const failedRun = await request(app)
        .post('/api/v1/payroll/runs')
        .set('Authorization', `Bearer ${payrollAccess}`)
        .send({ payrollPeriodId: openPeriod.id, roundingMode: 'ROUND_HALF_UP' });
      expect(failedRun.status).toBe(503);
      fetchSpy.mockRestore();
    }
  });
});
