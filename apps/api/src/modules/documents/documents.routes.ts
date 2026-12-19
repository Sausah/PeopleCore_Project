import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { ROLE_HIERARCHY, Role } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const documentsRouter = Router();

documentsRouter.use(authenticate);

function deterministicEmbedding384(text: string): string {
  const vec: number[] = [];
  for (let i = 0; i < 384; i++) {
    const hash = crypto.createHash('sha256').update(`${i}:${text.toLowerCase()}`).digest();
    const val = (hash.readUInt16BE(0) / 65535) * 2 - 1;
    vec.push(Number(val.toFixed(6)));
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return `[${vec.map((v) => Number((v / norm).toFixed(6))).join(',')}]`;
}

documentsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actorRank = ROLE_HIERARCHY[req.user!.role];
    const allowedRoles = (Object.keys(ROLE_HIERARCHY) as Role[]).filter(
      (r) => ROLE_HIERARCHY[r] <= actorRank
    );

    const docs = await prisma.employeeDocument.findMany({
      where: {
        minRole: { in: allowedRoles },
        OR: [
          { ownerEmployeeId: null },
          ...(req.user!.employeeId ? [{ ownerEmployeeId: req.user!.employeeId }] : []),
          ...(['ADMIN', 'HR_OFFICER'].includes(req.user!.role) ? [{}] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        department: { select: { id: true, name: true } },
      },
    });

    res.json({ data: docs });
  } catch (err) {
    next(err);
  }
});

const createDocSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.string().min(2).max(60),
  minRole: z.enum(['ADMIN', 'HR_OFFICER', 'MANAGER', 'PAYROLL_SPECIALIST', 'EMPLOYEE']).default('EMPLOYEE'),
  departmentId: z.string().optional().nullable(),
  ownerEmployeeId: z.string().optional().nullable(),
  contentText: z.string().min(10).max(20000),
});

documentsRouter.post(
  '/',
  requirePermission('DOCUMENTS_WRITE'),
  validateBody(createDocSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doc = await prisma.employeeDocument.create({
        data: {
          title: req.body.title,
          category: req.body.category,
          minRole: req.body.minRole,
          departmentId: req.body.departmentId || null,
          ownerEmployeeId: req.body.ownerEmployeeId || null,
          contentText: req.body.contentText,
          createdById: req.user!.userId,
        },
      });

      const chunks = req.body.contentText
        .split(/\n{2,}/)
        .map((c: string) => c.trim())
        .filter(Boolean);
      const effectiveChunks = chunks.length > 0 ? chunks : [req.body.contentText];

      for (let i = 0; i < effectiveChunks.length; i++) {
        const chunk = effectiveChunks[i];
        const embStr = deterministicEmbedding384(chunk);
        const embId = crypto.randomUUID();
        try {
          await prisma.$executeRawUnsafe(
            `INSERT INTO "DocumentEmbedding" ("id", "documentId", "chunkIndex", "content", "minRole", "departmentId", "ownerEmployeeId", "embedding", "createdAt")
             VALUES ($1, $2, $3, $4, $5::"Role", $6, $7, $8::vector, NOW())`,
            embId,
            doc.id,
            i,
            chunk,
            doc.minRole,
            doc.departmentId,
            doc.ownerEmployeeId,
            embStr
          );
        } catch {
          await prisma.$executeRawUnsafe(
            `INSERT INTO "DocumentEmbedding" ("id", "documentId", "chunkIndex", "content", "minRole", "departmentId", "ownerEmployeeId", "createdAt")
             VALUES ($1, $2, $3, $4, $5::"Role", $6, $7, NOW())`,
            embId,
            doc.id,
            i,
            chunk,
            doc.minRole,
            doc.departmentId,
            doc.ownerEmployeeId
          );
        }
      }

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'DOCUMENT_CREATED',
        resourceType: 'EmployeeDocument',
        resourceId: doc.id,
        metadata: { minRole: doc.minRole, chunks: effectiveChunks.length },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: doc });
    } catch (err) {
      next(err);
    }
  }
);
