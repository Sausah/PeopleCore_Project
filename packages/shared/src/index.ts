import { z } from 'zod';

export const ROLES = [
  'ADMIN',
  'HR_OFFICER',
  'MANAGER',
  'PAYROLL_SPECIALIST',
  'EMPLOYEE',
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_HIERARCHY: Record<Role, number> = {
  EMPLOYEE: 1,
  MANAGER: 2,
  PAYROLL_SPECIALIST: 3,
  HR_OFFICER: 4,
  ADMIN: 5,
};

export const PERMISSIONS = {
  EMPLOYEES_READ_ALL: ['ADMIN', 'HR_OFFICER', 'PAYROLL_SPECIALIST'],
  EMPLOYEES_READ_TEAM: ['ADMIN', 'HR_OFFICER', 'MANAGER'],
  EMPLOYEES_WRITE: ['ADMIN', 'HR_OFFICER'],
  DEPARTMENTS_WRITE: ['ADMIN', 'HR_OFFICER'],
  WORKFLOWS_MANAGE: ['ADMIN', 'HR_OFFICER'],
  SHIFTS_WRITE: ['ADMIN', 'HR_OFFICER'],
  ATTENDANCE_READ_ALL: ['ADMIN', 'HR_OFFICER'],
  ATTENDANCE_READ_TEAM: ['ADMIN', 'HR_OFFICER', 'MANAGER'],
  LEAVES_APPROVE: ['ADMIN', 'HR_OFFICER', 'MANAGER'],
  COMPENSATION_READ: ['ADMIN', 'PAYROLL_SPECIALIST', 'HR_OFFICER'],
  COMPENSATION_WRITE: ['ADMIN', 'PAYROLL_SPECIALIST'],
  PAYROLL_RUN: ['ADMIN', 'PAYROLL_SPECIALIST'],
  PAYROLL_APPROVE: ['ADMIN', 'PAYROLL_SPECIALIST'],
  PAYSLIPS_READ_ALL: ['ADMIN', 'PAYROLL_SPECIALIST'],
  REVIEWS_MANAGE: ['ADMIN', 'HR_OFFICER', 'MANAGER'],
  DOCUMENTS_WRITE: ['ADMIN', 'HR_OFFICER'],
  AUDIT_READ: ['ADMIN', 'HR_OFFICER'],
  ANALYTICS_READ: ['ADMIN', 'HR_OFFICER', 'PAYROLL_SPECIALIST', 'MANAGER'],
  SETTINGS_WRITE: ['ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type PermissionKey = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: PermissionKey): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(16, 'Refresh token is required'),
});

export const createEmployeeSchema = z.object({
  email: z.string().email(),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  employeeCode: z.string().min(2).max(32),
  role: z.enum(ROLES).default('EMPLOYEE'),
  departmentId: z.string().min(1),
  managerId: z.string().optional().nullable(),
  jobTitle: z.string().min(2).max(120),
  phone: z.string().max(30).optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  hireDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  baseSalary: z.number().nonnegative().optional(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().omit({
  email: true,
  employeeCode: true,
});

export const createDepartmentSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(20),
  description: z.string().max(500).optional(),
  managerId: z.string().optional().nullable(),
});

export const createShiftSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(20),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  isOvernight: z.boolean().default(false),
  standardMinutes: z.number().int().min(60).max(960).default(480),
});

export const clockInSchema = z.object({
  shiftId: z.string().min(1),
  clockInAt: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

export const clockOutSchema = z.object({
  attendanceId: z.string().optional(),
  clockOutAt: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

export const createLeaveRequestSchema = z.object({
  leaveTypeId: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(3).max(500),
});

export const leaveDecisionSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().max(500).optional(),
});

export const createSalaryComponentSchema = z.object({
  employeeId: z.string().min(1),
  type: z.enum(['BASE_SALARY', 'ALLOWANCE', 'BONUS', 'DEDUCTION']),
  name: z.string().min(2).max(100),
  amount: z.number().nonnegative(),
  isRecurring: z.boolean().default(true),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const createPayrollPeriodSchema = z.object({
  name: z.string().min(3).max(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const runPayrollSchema = z.object({
  payrollPeriodId: z.string().min(1),
  idempotencyKey: z.string().min(8).max(128).optional(),
  roundingMode: z.enum(['ROUND_HALF_UP', 'ROUND_HALF_EVEN']).default('ROUND_HALF_UP'),
});

export const aiChatRequestSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().min(1).max(4000),
  approveActionId: z.string().optional(),
});

export const aiFeedbackSchema = z.object({
  rating: z.enum(['UP', 'DOWN']),
  comment: z.string().max(500).optional(),
});
