import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { PERMISSIONS, ROLES } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const settingsRouter = Router();

settingsRouter.use(authenticate);

settingsRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    res.json({ data: settings });
  } catch (err) {
    next(err);
  }
});

settingsRouter.get('/permissions', (_req: Request, res: Response) => {
  res.json({
    data: {
      roles: ROLES,
      permissions: PERMISSIONS,
    },
  });
});

const updateSettingSchema = z.object({
  key: z.string().min(2).max(100),
  value: z.record(z.unknown()),
  description: z.string().max(300).optional(),
});

settingsRouter.patch(
  '/',
  requirePermission('SETTINGS_WRITE'),
  validateBody(updateSettingSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { key, value, description } = req.body;
      const updated = await prisma.systemSetting.upsert({
        where: { key },
        update: { value, description, updatedById: req.user!.userId },
        create: { key, value, description, updatedById: req.user!.userId },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'SETTINGS_UPDATED',
        resourceType: 'SystemSetting',
        resourceId: key,
        metadata: { value },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);
