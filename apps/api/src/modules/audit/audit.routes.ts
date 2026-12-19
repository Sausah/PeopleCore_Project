import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { prisma } from '../../lib/prisma';

export const auditRouter = Router();

auditRouter.use(authenticate);

auditRouter.get(
  '/',
  requirePermission('AUDIT_READ'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(Number(req.query.limit || 50), 200);
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;

      const logs = await prisma.auditLog.findMany({
        where: action ? { action: { contains: action } } : undefined,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: {
          actor: { select: { id: true, email: true, role: true } },
        },
      });

      res.json({ data: logs });
    } catch (err) {
      next(err);
    }
  }
);
