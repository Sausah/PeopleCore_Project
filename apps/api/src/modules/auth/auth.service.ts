import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role } from '@peoplecore/shared';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateAccessToken(payload: {
  sub: string;
  email: string;
  role: Role;
  employeeId: string | null;
  departmentId: string | null;
}): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function generateRawRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

export async function loginWithEmailPassword(
  email: string,
  password: string,
  ctx: { requestId?: string; ip?: string }
) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      employee: {
        include: { department: true },
      },
    },
  });

  if (!user || !user.isActive || user.employee?.employmentStatus === 'TERMINATED') {
    await recordAuditLog({
      action: 'AUTH_LOGIN_FAILED',
      resourceType: 'User',
      metadata: { email: normalizedEmail, reason: 'USER_NOT_FOUND_OR_INACTIVE' },
      requestId: ctx.requestId,
      ipAddress: ctx.ip,
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_FAILED',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { reason: 'INVALID_PASSWORD' },
      requestId: ctx.requestId,
      ipAddress: ctx.ip,
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  const familyId = crypto.randomUUID();
  const rawRefreshToken = generateRawRefreshToken();
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      familyId,
      tokenHash,
      expiresAt,
    },
  });

  const accessToken = generateAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role as Role,
    employeeId: user.employee?.id ?? null,
    departmentId: user.employee?.departmentId ?? null,
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.role,
    action: 'AUTH_LOGIN_SUCCESS',
    resourceType: 'User',
    resourceId: user.id,
    requestId: ctx.requestId,
    ipAddress: ctx.ip,
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      employee: user.employee
        ? {
            id: user.employee.id,
            employeeCode: user.employee.employeeCode,
            firstName: user.employee.firstName,
            lastName: user.employee.lastName,
            jobTitle: user.employee.jobTitle,
            departmentId: user.employee.departmentId,
            departmentName: user.employee.department.name,
          }
        : null,
    },
  };
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  ctx: { requestId?: string; ip?: string }
) {
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { employee: { include: { department: true } } },
      },
    },
  });

  if (!existing) {
    throw new UnauthorizedError('Invalid refresh token');
  }

  // Reuse detection: if token was already used or revoked, revoke the ENTIRE token family!
  if (existing.usedAt || existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog({
      actorId: existing.userId,
      actorRole: existing.user.role,
      action: 'AUTH_TOKEN_REUSE_DETECTED',
      resourceType: 'RefreshToken',
      resourceId: existing.familyId,
      metadata: { reason: 'REFRESH_TOKEN_REUSE_REVOKED_FAMILY' },
      requestId: ctx.requestId,
      ipAddress: ctx.ip,
    });
    throw new UnauthorizedError('Refresh token reuse detected. Session family revoked.');
  }

  if (existing.expiresAt < new Date() || !existing.user.isActive) {
    throw new UnauthorizedError('Refresh token expired or account inactive');
  }

  const nextRawRefreshToken = generateRawRefreshToken();
  const nextTokenHash = hashToken(nextRawRefreshToken);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400 * 1000);

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: existing.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: existing.userId,
        familyId: existing.familyId,
        tokenHash: nextTokenHash,
        expiresAt,
      },
    }),
  ]);

  const accessToken = generateAccessToken({
    sub: existing.user.id,
    email: existing.user.email,
    role: existing.user.role as Role,
    employeeId: existing.user.employee?.id ?? null,
    departmentId: existing.user.employee?.departmentId ?? null,
  });

  return {
    accessToken,
    refreshToken: nextRawRefreshToken,
  };
}

export async function revokeRefreshTokenFamily(
  rawRefreshToken: string | undefined,
  userId: string,
  ctx: { requestId?: string; ip?: string }
): Promise<void> {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (existing && existing.userId === userId) {
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  } else {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  await recordAuditLog({
    actorId: userId,
    action: 'AUTH_LOGOUT',
    resourceType: 'User',
    resourceId: userId,
    requestId: ctx.requestId,
    ipAddress: ctx.ip,
  });
}
