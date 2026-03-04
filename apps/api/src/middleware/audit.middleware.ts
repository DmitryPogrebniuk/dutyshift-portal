import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/prisma';
import { AuditCategory, AuditLevel, UserRole } from '@prisma/client';
import { AuthRequest } from './auth.middleware';

interface AuditOptions {
  category: AuditCategory;
  event: string;
  level?: AuditLevel;
  getDescription?: (req: Request, res: Response) => string;
}

export const auditLog = (opts: AuditOptions) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      setImmediate(async () => {
        try {
          const description =
            opts.getDescription?.(req, res) ||
            `${opts.event}: ${req.method} ${req.path}`;
          await prisma.auditLog.create({
            data: {
              level: opts.level || AuditLevel.INFO,
              category: opts.category,
              event: opts.event,
              userId: req.user?.id || null,
              ip: req.ip || req.socket.remoteAddress || null,
              description,
              details: {
                method: req.method,
                path: req.path,
                statusCode: res.statusCode,
                body: sanitizeBody(req.body),
              } as any,
            },
          });
        } catch (_err) {
          // don't block response on audit failure
        }
      });
      return originalJson(body);
    };
    next();
  };
};

export const createAuditLog = async (opts: {
  level?: AuditLevel;
  category: AuditCategory;
  event: string;
  userId?: string | null;
  ip?: string | null;
  description: string;
  details?: Record<string, unknown>;
}): Promise<void> => {
  try {
    await prisma.auditLog.create({
      data: {
        level: opts.level || AuditLevel.INFO,
        category: opts.category,
        event: opts.event,
        userId: opts.userId || null,
        ip: opts.ip || null,
        description: opts.description,
        details: opts.details ? (opts.details as any) : undefined,
      },
    });
  } catch (_err) {
    // silent
  }
};

function sanitizeBody(body: Record<string, unknown>): Record<string, unknown> {
  if (!body) return {};
  const result = { ...body };
  const sensitiveFields = ['password', 'passwordHash', 'token', 'apiKey'];
  for (const field of sensitiveFields) {
    if (result[field]) result[field] = '[REDACTED]';
  }
  return result;
}
