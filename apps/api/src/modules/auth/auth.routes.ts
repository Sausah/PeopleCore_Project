import { Router, Request, Response, NextFunction } from 'express';
import { loginSchema, refreshSchema } from '@peoplecore/shared';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import {
  loginWithEmailPassword,
  revokeRefreshTokenFamily,
  rotateRefreshToken,
} from './auth.service';

export const authRouter = Router();

authRouter.post(
  '/login',
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await loginWithEmailPassword(req.body.email, req.body.password, {
        requestId: req.requestId,
        ip: req.ip,
      });
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/refresh',
  validateBody(refreshSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await rotateRefreshToken(req.body.refreshToken, {
        requestId: req.requestId,
        ip: req.ip,
      });
      res.json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/logout', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    await revokeRefreshTokenFamily(refreshToken, req.user!.userId, {
      requestId: req.requestId,
      ip: req.ip,
    });
    res.json({ data: { loggedOut: true } });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        employee: {
          include: { department: true },
        },
      },
    });
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
});
