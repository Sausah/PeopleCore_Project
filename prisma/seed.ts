import { PrismaClient, Role, SalaryComponentType, WorkflowType, TaskStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const prisma = new PrismaClient();

function deterministicEmbedding384(text: string): string {
  const vec: number[] = [];
  for (let i = 0; i < 384; i++) {
    const hash = crypto.createHash('sha256').update(`${i}:${text.toLowerCase()}`).digest();
    const val = (hash.readUInt16BE(0) / 65535) * 2 - 1;
    vec.push(Number(val.toFixed(6)));
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  const normalized = vec.map((v) => Number((v / norm).toFixed(6)));
  return `[${normalized.join(',')}]`;
}

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEMO_SEED !== 'true') {
    console.log('Skipping demo seed in production.');
    return;
  }
  if (process.env.ENABLE_DEMO_SEED === 'false') {
    console.log('ENABLE_DEMO_SEED=false; skipping demo seed.');
    return;
  }

  const demoPassword = process.env.DEMO_USER_PASSWORD || 'PeopleCore@Demo2026!';
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  // 1. Departments
  const deptEng = await prisma.department.upsert({
    where: { code: 'ENG' },
    update: {},
    create: { code: 'ENG', name: 'Engineering', description: 'Platform & Product Engineering' },
  });
  const deptHR = await prisma.department.upsert({
    where: { code: 'HR' },
    update: {},
    create: { code: 'HR', name: 'Human Resources', description: 'People Operations & Talent' },
  });
  const deptFin = await prisma.department.upsert({
    where: { code: 'FIN' },
    update: {},
    create: { code: 'FIN', name: 'Finance & Payroll', description: 'Payroll, Accounting & Compliance' },
  });
  const deptOps = await prisma.department.upsert({
    where: { code: 'OPS' },
    update: {},
    create: { code: 'OPS', name: 'Operations', description: '24/7 Infrastructure & Support Operations' },
  });

  // 2. Demo Users & Employees (all 5 roles)
  const demoAccounts: Array<{
    email: string;
    role: Role;
    employeeCode: string;
    firstName: string;
    lastName: string;
    departmentId: string;
    jobTitle: string;
    baseSalary: string;
    allowance: string;
  }> = [
    {
      email: 'admin@peoplecore.local',
      role: 'ADMIN',
      employeeCode: 'PC-1001',
      firstName: 'Aarav',
      lastName: 'Mehta',
      departmentId: deptEng.id,
      jobTitle: 'VP of Platform & People Systems',
      baseSalary: '14000.00',
      allowance: '1500.00',
    },
    {
      email: 'hr@peoplecore.local',
      role: 'HR_OFFICER',
      employeeCode: 'PC-1002',
      firstName: 'Elena',
      lastName: 'Rostova',
      departmentId: deptHR.id,
      jobTitle: 'Senior HR Officer',
      baseSalary: '9500.00',
      allowance: '900.00',
    },
    {
      email: 'manager@peoplecore.local',
      role: 'MANAGER',
      employeeCode: 'PC-1003',
      firstName: 'Marcus',
      lastName: 'Vance',
      departmentId: deptEng.id,
      jobTitle: 'Engineering Manager',
      baseSalary: '11500.00',
      allowance: '1100.00',
    },
    {
      email: 'payroll@peoplecore.local',
      role: 'PAYROLL_SPECIALIST',
      employeeCode: 'PC-1004',
      firstName: 'Priya',
      lastName: 'Nair',
      departmentId: deptFin.id,
      jobTitle: 'Lead Payroll Specialist',
      baseSalary: '9800.00',
      allowance: '950.00',
    },
    {
      email: 'employee@peoplecore.local',
      role: 'EMPLOYEE',
      employeeCode: 'PC-1005',
      firstName: 'Jordan',
      lastName: 'Taylor',
      departmentId: deptEng.id,
      jobTitle: 'Software Engineer',
      baseSalary: '8200.00',
      allowance: '750.00',
    },
    {
      email: 'ops.employee@peoplecore.local',
      role: 'EMPLOYEE',
      employeeCode: 'PC-1006',
      firstName: 'Samira',
      lastName: 'Khan',
      departmentId: deptOps.id,
      jobTitle: 'Night Shift Reliability Engineer',
      baseSalary: '7900.00',
      allowance: '800.00',
    },
  ];

  const employeeMap: Record<string, string> = {};

  for (const acc of demoAccounts) {
    const user = await prisma.user.upsert({
      where: { email: acc.email },
      update: { role: acc.role, passwordHash, isActive: true },
      create: {
        email: acc.email,
        passwordHash,
        role: acc.role,
        isActive: true,
      },
    });

    const emp = await prisma.employee.upsert({
      where: { employeeCode: acc.employeeCode },
      update: {
        firstName: acc.firstName,
        lastName: acc.lastName,
        departmentId: acc.departmentId,
        jobTitle: acc.jobTitle,
      },
      create: {
        userId: user.id,
        employeeCode: acc.employeeCode,
        firstName: acc.firstName,
        lastName: acc.lastName,
        departmentId: acc.departmentId,
        jobTitle: acc.jobTitle,
        location: 'Remote / Hybrid HQ',
        phone: '+1-555-0100',
        hireDate: new Date('2025-01-15T00:00:00.000Z'),
      },
    });

    employeeMap[acc.email] = emp.id;

    // Salary Components (idempotent check)
    const existingComp = await prisma.salaryComponent.count({ where: { employeeId: emp.id } });
    if (existingComp === 0) {
      await prisma.salaryComponent.createMany({
        data: [
          {
            employeeId: emp.id,
            type: SalaryComponentType.BASE_SALARY,
            name: 'Monthly Base Salary',
            amount: acc.baseSalary,
            isRecurring: true,
            effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          },
          {
            employeeId: emp.id,
            type: SalaryComponentType.ALLOWANCE,
            name: 'Housing & Remote Allowance',
            amount: acc.allowance,
            isRecurring: true,
            effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          },
          {
            employeeId: emp.id,
            type: SalaryComponentType.DEDUCTION,
            name: 'Standard Tax & Benefit Withholding',
            amount: '1150.00',
            isRecurring: true,
            effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          },
        ],
      });
    }
  }

  // Reporting Hierarchy
  const adminEmpId = employeeMap['admin@peoplecore.local'];
  const managerEmpId = employeeMap['manager@peoplecore.local'];
  const regularEmpId = employeeMap['employee@peoplecore.local'];
  const opsEmpId = employeeMap['ops.employee@peoplecore.local'];

  await prisma.employee.update({ where: { id: managerEmpId }, data: { managerId: adminEmpId } });
  await prisma.employee.update({ where: { id: regularEmpId }, data: { managerId: managerEmpId } });
  await prisma.employee.update({ where: { id: opsEmpId }, data: { managerId: managerEmpId } });
  await prisma.department.update({ where: { id: deptEng.id }, data: { managerId: managerEmpId } });

  // 3. Shifts (Day & Overnight)
  const dayShift = await prisma.shift.upsert({
    where: { code: 'DAY_09_17' },
    update: {},
    create: {
      name: 'Standard Day Shift',
      code: 'DAY_09_17',
      startTime: '09:00',
      endTime: '17:00',
      isOvernight: false,
      standardMinutes: 480,
    },
  });

  const nightShift = await prisma.shift.upsert({
    where: { code: 'NIGHT_22_06' },
    update: {},
    create: {
      name: 'Overnight Operations Shift',
      code: 'NIGHT_22_06',
      startTime: '22:00',
      endTime: '06:00',
      isOvernight: true,
      standardMinutes: 480,
    },
  });

  // Sample Overnight Attendance Record
  const existingAtt = await prisma.attendanceRecord.count({ where: { employeeId: opsEmpId } });
  if (existingAtt === 0) {
    await prisma.attendanceRecord.create({
      data: {
        employeeId: opsEmpId,
        shiftId: nightShift.id,
        clockIn: new Date('2026-12-10T22:00:00.000Z'),
        clockOut: new Date('2026-12-11T07:00:00.000Z'),
        workedMinutes: 540,
        overtimeMinutes: 60,
        isOvernight: true,
        notes: 'Overnight deployment monitoring (1h overtime)',
      },
    });
    await prisma.attendanceRecord.create({
      data: {
        employeeId: regularEmpId,
        shiftId: dayShift.id,
        clockIn: new Date('2026-12-11T09:00:00.000Z'),
        clockOut: new Date('2026-12-11T17:30:00.000Z'),
        workedMinutes: 510,
        overtimeMinutes: 30,
        isOvernight: false,
        notes: 'Sprint release support',
      },
    });
  }

  // 4. Leave Types & Balances
  const annualLeave = await prisma.leaveType.upsert({
    where: { code: 'ANNUAL' },
    update: {},
    create: { name: 'Annual Paid Leave', code: 'ANNUAL', isPaid: true, annualQuota: '20.00' },
  });
  const sickLeave = await prisma.leaveType.upsert({
    where: { code: 'SICK' },
    update: {},
    create: { name: 'Sick Leave', code: 'SICK', isPaid: true, annualQuota: '10.00' },
  });
  const unpaidLeave = await prisma.leaveType.upsert({
    where: { code: 'UNPAID' },
    update: {},
    create: { name: 'Unpaid Leave', code: 'UNPAID', isPaid: false, annualQuota: '30.00' },
  });

  for (const empId of Object.values(employeeMap)) {
    for (const lt of [annualLeave, sickLeave, unpaidLeave]) {
      await prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: empId, leaveTypeId: lt.id, year: 2026 } },
        update: {},
        create: {
          employeeId: empId,
          leaveTypeId: lt.id,
          year: 2026,
          allocated: lt.annualQuota,
          used: '0.00',
        },
      });
    }
  }

  // 5. Sample Onboarding Tasks
  const existingTasks = await prisma.workflowTask.count({ where: { employeeId: regularEmpId } });
  if (existingTasks === 0) {
    await prisma.workflowTask.createMany({
      data: [
        {
          employeeId: regularEmpId,
          workflowType: WorkflowType.ONBOARDING,
          title: 'Complete Security & Compliance Training',
          description: 'Review PeopleCore data handling & RBAC rules.',
          assigneeRole: Role.EMPLOYEE,
          status: TaskStatus.COMPLETED,
          completedAt: new Date('2026-01-20T12:00:00.000Z'),
        },
        {
          employeeId: regularEmpId,
          workflowType: WorkflowType.ONBOARDING,
          title: 'Provision Engineering Workstation & SSO',
          description: 'Verify developer laptop encryption and SSO MFA.',
          assigneeRole: Role.ADMIN,
          status: TaskStatus.IN_PROGRESS,
        },
      ],
    });
  }

  // 6. Sample Payroll Period
  await prisma.payrollPeriod.upsert({
    where: { name: '2026-12 Monthly Cycle' },
    update: {},
    create: {
      name: '2026-12 Monthly Cycle',
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      status: 'OPEN',
    },
  });

  // 7. Sample Performance Review
  const existingReviews = await prisma.performanceReview.count({ where: { employeeId: regularEmpId } });
  if (existingReviews === 0) {
    await prisma.performanceReview.create({
      data: {
        employeeId: regularEmpId,
        reviewerId: managerEmpId,
        cycleName: '2026 H2 Performance Cycle',
        rating: 4,
        goalsSummary: 'Delivered core HRMS attendance & API reliability upgrades.',
        selfAssessment: 'Completed overnight shift engine and zero-downtime schema updates.',
        managerFeedback: 'Strong technical ownership and collaborative code reviews.',
        status: 'FINALIZED',
      },
    });
  }

  // 8. Policy & Knowledge Documents + pgvector Embeddings
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@peoplecore.local' } });
  const docs = [
    {
      title: 'PeopleCore Leave & PTO Policy 2026',
      category: 'POLICY',
      minRole: Role.EMPLOYEE,
      contentText:
        'Full-time employees receive 20 days of Annual Paid Leave and 10 days of Sick Leave per calendar year. Leave requests must not overlap with previously approved or pending requests. Unpaid leave is deducted proportionally from monthly base salary.',
    },
    {
      title: 'Overnight Shift & Overtime Compensation Policy',
      category: 'POLICY',
      minRole: Role.EMPLOYEE,
      contentText:
        'Standard shifts are 8 hours (480 minutes). Overnight shifts crossing midnight (e.g., 22:00 to 06:00) are calculated continuously across calendar days. Minutes worked beyond 480 minutes qualify as overtime paid at 1.5x the hourly rate.',
    },
    {
      title: 'Confidential Payroll Governance & Rounding SOP',
      category: 'PAYROLL_SOP',
      minRole: Role.PAYROLL_SPECIALIST,
      contentText:
        'All payroll runs must execute via the Python Decimal calculation engine with ROUND_HALF_UP to 2 decimal places. Payroll runs require explicit PAYROLL_SPECIALIST or ADMIN approval before locking and generating mock bank disbursement files.',
    },
  ];

  for (const d of docs) {
    const existing = await prisma.employeeDocument.findFirst({ where: { title: d.title } });
    if (!existing) {
      const createdDoc = await prisma.employeeDocument.create({
        data: {
          title: d.title,
          category: d.category,
          minRole: d.minRole,
          contentText: d.contentText,
          createdById: adminUser.id,
        },
      });
      const embStr = deterministicEmbedding384(d.contentText);
      const embId = crypto.randomUUID();
      try {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "DocumentEmbedding" ("id", "documentId", "chunkIndex", "content", "minRole", "embedding", "createdAt")
           VALUES ($1, $2, 0, $3, $4::"Role", $5::vector, NOW())`,
          embId,
          createdDoc.id,
          d.contentText,
          d.minRole,
          embStr
        );
      } catch {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "DocumentEmbedding" ("id", "documentId", "chunkIndex", "content", "minRole", "createdAt")
           VALUES ($1, $2, 0, $3, $4::"Role", NOW())`,
          embId,
          createdDoc.id,
          d.contentText,
          d.minRole
        );
      }
    }
  }

  // 9. System Settings
  await prisma.systemSetting.upsert({
    where: { key: 'payroll.roundingMode' },
    update: {},
    create: {
      key: 'payroll.roundingMode',
      value: { mode: 'ROUND_HALF_UP', decimalPlaces: 2 },
      description: 'Global payroll decimal rounding mode',
    },
  });
  await prisma.systemSetting.upsert({
    where: { key: 'ai.enabled' },
    update: {},
    create: {
      key: 'ai.enabled',
      value: { enabled: true, provider: 'mock' },
      description: 'Feature flag controlling AI HR Assistant availability',
    },
  });

  console.log('PeopleCore demo seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
