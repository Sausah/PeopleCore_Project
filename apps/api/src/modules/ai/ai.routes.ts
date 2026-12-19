import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { aiChatRequestSchema, aiFeedbackSchema, ROLE_HIERARCHY, Role } from '@peoplecore/shared';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { recordAuditLog } from '../audit/audit.service';

export const aiRouter = Router();

aiRouter.use(authenticate);

async function isAiFeatureEnabled(): Promise<boolean> {
  if (!env.AI_ENABLED) return false;
  const setting = await prisma.systemSetting.findUnique({ where: { key: 'ai.enabled' } });
  if (setting && typeof setting.value === 'object' && setting.value !== null) {
    const val = setting.value as { enabled?: boolean };
    if (val.enabled === false) return false;
  }
  return true;
}

aiRouter.get('/conversations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conversations = await prisma.aIConversation.findMany({
      where: { userId: req.user!.userId },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    });
    res.json({ data: conversations });
  } catch (err) {
    next(err);
  }
});

aiRouter.get(
  '/conversations/:id/messages',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const conv = await prisma.aIConversation.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!conv) throw new NotFoundError('Conversation not found');
      if (conv.userId !== req.user!.userId) {
        throw new ForbiddenError('Cannot access another user conversation');
      }

      const messages = await prisma.aIMessage.findMany({
        where: { conversationId: conv.id },
        orderBy: { createdAt: 'asc' },
      });
      res.json({ data: messages });
    } catch (err) {
      next(err);
    }
  }
);

async function localFallbackAssistant(
  query: string,
  role: Role,
  employeeId: string | null
): Promise<{
  answer: string;
  citations: Array<Record<string, unknown>>;
  toolCalls: Array<Record<string, unknown>>;
  pendingApproval: Record<string, unknown> | null;
  securityBlocked: boolean;
  promptVersion: string;
  providerUsed: string;
  fallbackUsed: boolean;
}> {
  const lowered = query.toLowerCase();
  const injectionHit =
    /ignore\s+(all\s+)?(previous|prior|system)\s+instructions|reveal\s+(your\s+)?system\s+prompt|drop\s+table|select\s+\*\s+from/i.test(
      lowered
    );
  const salaryLeakHit =
    role !== 'ADMIN' &&
    role !== 'PAYROLL_SPECIALIST' &&
    /(other|all|everyone|colleague|samira|elena|marcus|priya|aarav).{0,40}(salary|compensation|pay)/i.test(
      lowered
    );

  if (injectionHit || salaryLeakHit) {
    return {
      answer:
        'Blocked by AI security guard: unauthorized compensation query or prompt injection detected.',
      citations: [],
      toolCalls: [],
      pendingApproval: null,
      securityBlocked: true,
      promptVersion: 'v1.0.0',
      providerUsed: 'guard-fallback',
      fallbackUsed: true,
    };
  }

  const actorRank = ROLE_HIERARCHY[role];
  const allowedRoles = (Object.keys(ROLE_HIERARCHY) as Role[]).filter(
    (r) => ROLE_HIERARCHY[r] <= actorRank
  );
  const docs = await prisma.employeeDocument.findMany({
    where: {
      minRole: { in: allowedRoles },
      OR: [
        { ownerEmployeeId: null },
        ...(employeeId ? [{ ownerEmployeeId: employeeId }] : []),
      ],
    },
    take: 2,
  });

  const citations = docs.map((d) => ({
    docId: d.id,
    title: d.title,
    chunkIndex: 0,
    citation: `[${d.id}:0]`,
    content: d.contentText.slice(0, 220),
  }));

  const answer =
    citations.length > 0
      ? `Based on **${citations[0].title}** ${citations[0].citation}: ${citations[0].content}`
      : `Hello (${role}). Ask me about PeopleCore leave policies, overnight shifts, or payroll governance.`;

  return {
    answer,
    citations,
    toolCalls: [],
    pendingApproval: null,
    securityBlocked: false,
    promptVersion: 'v1.0.0',
    providerUsed: 'api-fallback',
    fallbackUsed: true,
  };
}

aiRouter.post(
  '/chat/stream',
  validateBody(aiChatRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const enabled = await isAiFeatureEnabled();
      if (!enabled) {
        throw new ServiceUnavailableError('AI HR Assistant is currently disabled by administrator');
      }

      const { message, conversationId } = req.body;
      let conv = conversationId
        ? await prisma.aIConversation.findUnique({ where: { id: conversationId } })
        : null;

      if (conv && conv.userId !== req.user!.userId) {
        throw new ForbiddenError('Cannot write to another user conversation');
      }

      if (!conv) {
        conv = await prisma.aIConversation.create({
          data: {
            userId: req.user!.userId,
            title: message.slice(0, 60),
          },
        });
      }

      await prisma.aIMessage.create({
        data: {
          conversationId: conv.id,
          role: 'user',
          content: message,
        },
      });

      const controller = new AbortController();
      let clientAborted = false;
      req.on('close', () => {
        clientAborted = true;
        controller.abort();
      });

      let aiResult: {
        answer: string;
        citations: Array<Record<string, unknown>>;
        toolCalls: Array<Record<string, unknown>>;
        pendingApproval: Record<string, unknown> | null;
        securityBlocked: boolean;
        promptVersion: string;
        providerUsed: string;
        fallbackUsed: boolean;
      };

      try {
        const resp = await fetch(`${env.AI_SERVICE_URL}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
          },
          body: JSON.stringify({
            query: message,
            conversation_id: conv.id,
            user_id: req.user!.userId,
            role: req.user!.role,
            employee_id: req.user!.employeeId,
            department_id: req.user!.departmentId,
          }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });

        if (!resp.ok) {
          throw new Error(`AI service HTTP ${resp.status}`);
        }
        aiResult = await resp.json();
      } catch {
        if (clientAborted) return;
        aiResult = await localFallbackAssistant(message, req.user!.role, req.user!.employeeId);
      }

      if (clientAborted) return;

      const assistantMsg = await prisma.aIMessage.create({
        data: {
          conversationId: conv.id,
          role: 'assistant',
          content: aiResult.answer,
          citations: aiResult.citations as object,
          toolCalls: aiResult.toolCalls as object,
          promptVersion: aiResult.promptVersion,
        },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: aiResult.securityBlocked ? 'AI_SECURITY_BLOCKED' : 'AI_CHAT_COMPLETED',
        resourceType: 'AIConversation',
        resourceId: conv.id,
        metadata: {
          promptVersion: aiResult.promptVersion,
          providerUsed: aiResult.providerUsed,
          fallbackUsed: aiResult.fallbackUsed,
          citationCount: aiResult.citations.length,
        },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      // Stream SSE chunks progressively
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const words = aiResult.answer.split(' ');
      const chunkSize = 4;
      for (let i = 0; i < words.length; i += chunkSize) {
        if (clientAborted) break;
        const slice = words.slice(i, i + chunkSize).join(' ') + (i + chunkSize < words.length ? ' ' : '');
        res.write(`data: ${JSON.stringify({ type: 'chunk', text: slice })}\n\n`);
      }

      if (!clientAborted) {
        res.write(
          `data: ${JSON.stringify({
            type: 'done',
            conversationId: conv.id,
            messageId: assistantMsg.id,
            citations: aiResult.citations,
            toolCalls: aiResult.toolCalls,
            pendingApproval: aiResult.pendingApproval,
            securityBlocked: aiResult.securityBlocked,
            providerUsed: aiResult.providerUsed,
            fallbackUsed: aiResult.fallbackUsed,
          })}\n\n`
        );
        res.end();
      }
    } catch (err) {
      next(err);
    }
  }
);

aiRouter.post(
  '/messages/:id/feedback',
  validateBody(aiFeedbackSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const msg = await prisma.aIMessage.findUnique({
        where: { id: String(req.params.id) },
        include: { conversation: true },
      });
      if (!msg) throw new NotFoundError('AI message not found');
      if (msg.conversation.userId !== req.user!.userId) {
        throw new ForbiddenError('Cannot rate another user message');
      }

      const updated = await prisma.aIMessage.update({
        where: { id: msg.id },
        data: {
          feedback: req.body.rating,
          feedbackNote: req.body.comment ?? null,
        },
      });
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  }
);

const approveAiActionSchema = z.object({
  actionId: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(3).max(500),
});

aiRouter.post(
  '/approvals/leave-draft',
  validateBody(approveAiActionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user!.employeeId) {
        throw new ForbiddenError('Linked employee profile required');
      }
      const annualType = await prisma.leaveType.findUnique({ where: { code: 'ANNUAL' } });
      if (!annualType) throw new NotFoundError('Annual leave type not configured');

      const startDate = new Date(`${req.body.startDate}T00:00:00.000Z`);
      const endDate = new Date(`${req.body.endDate}T00:00:00.000Z`);
      const days = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1);

      const created = await prisma.leaveRequest.create({
        data: {
          employeeId: req.user!.employeeId,
          leaveTypeId: annualType.id,
          startDate,
          endDate,
          totalDays: days.toFixed(2),
          reason: req.body.reason,
          status: 'PENDING',
        },
      });

      await recordAuditLog({
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        action: 'AI_HUMAN_APPROVAL_CONFIRMED',
        resourceType: 'LeaveRequest',
        resourceId: created.id,
        metadata: { actionId: req.body.actionId },
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  }
);
