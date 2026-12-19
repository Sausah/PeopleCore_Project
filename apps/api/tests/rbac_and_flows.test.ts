import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';

const app = createApp();

function signTestJwt(role: string, userId = 'u-1', employeeId = 'emp-1') {
  return jwt.sign(
    {
      sub: userId,
      email: `${role.toLowerCase()}@peoplecore.local`,
      role,
      employeeId,
      departmentId: 'dept-1',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}

describe('Express API Security, RBAC & Business Rules (Supertest)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);
  });

  it('authenticates valid demo user and rejects invalid password', async () => {
    const hash = await bcrypt.hash('PeopleCore@Demo2026!', 6);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-admin',
      email: 'admin@peoplecore.local',
      passwordHash: hash,
      role: 'ADMIN',
      isActive: true,
      employee: {
        id: 'emp-admin',
        employeeCode: 'PC-1001',
        firstName: 'Aarav',
        lastName: 'Mehta',
        jobTitle: 'VP',
        departmentId: 'dept-1',
        employmentStatus: 'ACTIVE',
        department: { name: 'Engineering' },
      },
    } as never);
    vi.spyOn(prisma.refreshToken, 'create').mockResolvedValue({ id: 'rt-1' } as never);

    const ok = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@peoplecore.local', password: 'PeopleCore@Demo2026!' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.accessToken).toBeTruthy();
    expect(ok.body.data.refreshToken).toBeTruthy();

    const bad = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@peoplecore.local', password: 'WrongPassword123!' });
    expect(bad.status).toBe(401);
  });

  it('detects refresh token reuse and revokes the entire token family', async () => {
    const updateManySpy = vi
      .spyOn(prisma.refreshToken, 'updateMany')
      .mockResolvedValue({ count: 2 } as never);

    vi.spyOn(prisma.refreshToken, 'findUnique').mockResolvedValue({
      id: 'rt-used',
      userId: 'u-1',
      familyId: 'fam-999',
      tokenHash: 'hash',
      usedAt: new Date(),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u-1',
        email: 'employee@peoplecore.local',
        role: 'EMPLOYEE',
        isActive: true,
        employee: null,
      },
    } as never);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'a'.repeat(32) });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/reuse detected/i);
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { familyId: 'fam-999', revokedAt: null },
      })
    );
  });

  it('enforces server-side RBAC for EMPLOYEE vs PAYROLL_SPECIALIST', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation(async (args) => {
      const id = (args as { where: { id: string } }).where.id;
      const role = id === 'u-payroll' ? 'PAYROLL_SPECIALIST' : 'EMPLOYEE';
      return {
        id,
        email: `${role.toLowerCase()}@peoplecore.local`,
        role,
        isActive: true,
        employee: { id: 'emp-1', departmentId: 'dept-1', employmentStatus: 'ACTIVE' },
      } as never;
    });

    const empJwt = signTestJwt('EMPLOYEE', 'u-emp');
    const compDenied = await request(app)
      .post('/api/v1/compensation')
      .set('Authorization', `Bearer ${empJwt}`)
      .send({
        employeeId: 'emp-2',
        type: 'BONUS',
        name: 'Hack',
        amount: 1000,
        effectiveFrom: '2026-12-01',
      });
    expect(compDenied.status).toBe(403);

    const auditDenied = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${empJwt}`);
    expect(auditDenied.status).toBe(403);

    const payrollDenied = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${empJwt}`)
      .send({ payrollPeriodId: 'p-1' });
    expect(payrollDenied.status).toBe(403);
  });

  it('rejects overlapping leave requests with 409 Conflict', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-emp',
      email: 'employee@peoplecore.local',
      role: 'EMPLOYEE',
      isActive: true,
      employee: { id: 'emp-1', departmentId: 'dept-1', employmentStatus: 'ACTIVE' },
    } as never);
    vi.spyOn(prisma.leaveType, 'findUnique').mockResolvedValue({
      id: 'lt-1',
      code: 'ANNUAL',
      name: 'Annual',
      isPaid: true,
    } as never);
    vi.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue({
      id: 'lr-existing',
      status: 'APPROVED',
      startDate: new Date('2026-12-22T00:00:00.000Z'),
      endDate: new Date('2026-12-24T00:00:00.000Z'),
    } as never);

    const empJwt = signTestJwt('EMPLOYEE', 'u-emp');
    const res = await request(app)
      .post('/api/v1/leaves/requests')
      .set('Authorization', `Bearer ${empJwt}`)
      .send({
        leaveTypeId: 'lt-1',
        startDate: '2026-12-23',
        endDate: '2026-12-25',
        reason: 'Overlapping holiday request',
      });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/overlaps/i);
  });

  it('prevents duplicate payroll runs and handles Python payroll engine failure cleanly', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-pay',
      email: 'payroll@peoplecore.local',
      role: 'PAYROLL_SPECIALIST',
      isActive: true,
      employee: { id: 'emp-pay', departmentId: 'dept-fin', employmentStatus: 'ACTIVE' },
    } as never);

    const payJwt = signTestJwt('PAYROLL_SPECIALIST', 'u-pay', 'emp-pay');

    // Case 1: Idempotent replay returns existing run without duplicate calculation
    vi.spyOn(prisma.payrollRun, 'findUnique').mockResolvedValueOnce({
      id: 'run-1',
      payrollPeriodId: 'per-1',
      status: 'PENDING_APPROVAL',
    } as never);

    const replay = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${payJwt}`)
      .send({ payrollPeriodId: 'per-1', idempotencyKey: 'idem-key-12345' });
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);

    // Case 2: Duplicate period with existing payslips returns 409 Conflict
    vi.spyOn(prisma.payrollRun, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.payrollPeriod, 'findUnique').mockResolvedValueOnce({
      id: 'per-1',
      status: 'OPEN',
      startDate: new Date('2026-12-01'),
      endDate: new Date('2026-12-31'),
      runs: [],
    } as never);
    vi.spyOn(prisma.payslip, 'count').mockResolvedValueOnce(5);

    const dup = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${payJwt}`)
      .send({ payrollPeriodId: 'per-1', idempotencyKey: 'idem-key-new-99' });
    expect(dup.status).toBe(409);

    // Case 3: Python Payroll engine unreachable returns 503
    vi.spyOn(prisma.payrollRun, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.payrollPeriod, 'findUnique').mockResolvedValueOnce({
      id: 'per-2',
      status: 'OPEN',
      startDate: new Date('2027-01-01'),
      endDate: new Date('2027-01-31'),
      runs: [],
    } as never);
    vi.spyOn(prisma.payslip, 'count').mockResolvedValueOnce(0);
    vi.spyOn(prisma.employee, 'findMany').mockResolvedValueOnce([]);
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Connection refused'));

    const fail = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${payJwt}`)
      .send({ payrollPeriodId: 'per-2', idempotencyKey: 'idem-key-fail-99' });
    expect(fail.status).toBe(503);
  });

  it('blocks AI assistant requests when AI feature flag is disabled in settings', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'u-emp',
      email: 'employee@peoplecore.local',
      role: 'EMPLOYEE',
      isActive: true,
      employee: { id: 'emp-1', departmentId: 'dept-1', employmentStatus: 'ACTIVE' },
    } as never);
    vi.spyOn(prisma.systemSetting, 'findUnique').mockResolvedValue({
      key: 'ai.enabled',
      value: { enabled: false },
    } as never);

    const empJwt = signTestJwt('EMPLOYEE', 'u-emp');
    const res = await request(app)
      .post('/api/v1/ai/chat/stream')
      .set('Authorization', `Bearer ${empJwt}`)
      .send({ message: 'What is our leave policy?' });
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/disabled/i);
  });
});
