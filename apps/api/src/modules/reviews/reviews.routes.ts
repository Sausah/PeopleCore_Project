import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

export const reviewsRouter = Router();

reviewsRouter.use(authenticate);

reviewsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const where: Record<string, unknown> = {};
    if (['ADMIN', 'HR_OFFICER'].includes(req.user!.role)) {
      if (typeof req.query.employeeId === 'string') where.employeeId = req.query.employeeId;
    } else if (req.user!.role === 'MANAGER' && req.user!.employeeId) {
      const reports = await prisma.employee.findMany({
        where: { managerId: req.user!.employeeId },
        select: { id: true },
      });
      where.employeeId = { in: [req.user!.employeeId, ...reports.map((r) => r.id)] };
    } else if (req.user!.employeeId) {
      where.employeeId = req.user!.employeeId;
    }

    const reviews = await prisma.performanceReview.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
        reviewer: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    res.json({ data: reviews });
  } catch (err) {
    next(err);
  }
});

const createReviewSchema = z.object({
  employeeId: z.string().min(1),
  cycleName: z.string().min(2).max(100),
  goalsSummary: z.string().min(5).max(2000),
});

reviewsRouter.post(
  '/',
  requirePermission('REVIEWS_MANAGE'),
  validateBody(createReviewSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reviewerId = req.user!.employeeId;
      if (!reviewerId) throw new BadRequestError('Reviewer employee profile required');

      const review = await prisma.performanceReview.create({
        data: {
          employeeId: req.body.employeeId,
          reviewerId,
          cycleName: req.body.cycleName,
          goalsSummary: req.body.goalsSummary,
          status: 'DRAFT',
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true } },
        },
      });
      res.status(201).json({ data: review });
    } catch (err) {
      next(err);
    }
  }
);

const updateReviewSchema = z.object({
  selfAssessment: z.string().max(2000).optional(),
  managerFeedback: z.string().max(2000).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  status: z.enum(['DRAFT', 'SELF_SUBMITTED', 'FINALIZED']).optional(),
});

reviewsRouter.patch(
  '/:id',
  validateBody(updateReviewSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const review = await prisma.performanceReview.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!review) throw new NotFoundError('Review not found');

      const isSelf = req.user!.employeeId === review.employeeId;
      const isManagerOrHR =
        ['ADMIN', 'HR_OFFICER'].includes(req.user!.role) ||
        req.user!.employeeId === review.reviewerId;

      if (!isSelf && !isManagerOrHR) {
        throw new ForbiddenError('Not permitted to update this performance review');
      }

      const data = isManagerOrHR
        ? req.body
        : {
            selfAssessment: req.body.selfAssessment,
            status: req.body.status === 'SELF_SUBMITTED' ? 'SELF_SUBMITTED' : undefined,
          };

      const updated = await prisma.performanceReview.update({
        where: { id: review.id },
        data,
      });
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);
