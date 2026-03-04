import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { UserRole } from '@prisma/client';
import { emailService } from '../notifications/email.service';
import { telegramService, initTelegramBot } from '../notifications/telegram.service';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { addCurriClient } from '../curri/curri-events';
import jwt from 'jsonwebtoken';
import { config } from '../../config';
import path from 'path';
import fs from 'fs';

const router = Router();

// SSE endpoint BEFORE authenticate middleware — EventSource cannot send headers,
// so we verify the JWT from query param manually
router.get('/curri-stream', (req: AuthRequest, res: Response): void => {
  const queryToken = (req.query.token as string) || '';
  const headerToken = (req.headers.authorization || '').replace('Bearer ', '');
  const token = headerToken || queryToken;

  if (!token) {
    res.status(401).end();
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwt.accessSecret) as {
      sub: string; email: string; role: string; fullName: string;
    };
    if (payload.role !== 'ADMIN' && payload.role !== 'SUPERADMIN') {
      res.status(403).end();
      return;
    }
  } catch {
    res.status(401).end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Send last 20 calls from DB immediately on connect
  prisma.callLog.findMany({
    orderBy: { timestamp: 'desc' },
    take: 20,
    include: { routedUser: { select: { fullName: true } } },
  }).then(recent => {
    // Send in chronological order (oldest first)
    [...recent].reverse().forEach(entry => {
      const event = {
        timestamp: entry.timestamp.toISOString(),
        callingParty: entry.callingParty,
        calledParty: entry.calledParty,
        routedTo: entry.routedTo || '',
        routedUserName: entry.routedUser?.fullName || '',
        isFallback: entry.isFallback,
        responseTimeMs: entry.responseTimeMs || 0,
        clientIp: '',
        status: 'ok' as const,
        historic: true,
      };
      try { res.write(`data: ${JSON.stringify(event)}\n\n`); } catch {}
    });
  }).catch(() => {});

  const ping = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { clearInterval(ping); }
  }, 25000);

  res.on('close', () => clearInterval(ping));
  addCurriClient(res);
});

router.use(authenticate);
router.use(requireRole(UserRole.ADMIN, UserRole.SUPERADMIN));

// Dashboard stats
router.get('/dashboard', async (_req, res: Response): Promise<void> => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  const [callsToday, callsWeek, totalUsers, activeUsers, recentEvents] = await Promise.all([
    prisma.callLog.count({ where: { timestamp: { gte: today } } }),
    prisma.callLog.count({ where: { timestamp: { gte: weekAgo } } }),
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { user: { select: { fullName: true } } },
    }),
  ]);

  res.json({
    success: true,
    data: {
      callsToday,
      callsWeek,
      totalUsers,
      activeUsers,
      recentEvents,
    },
  });
});

// System config
router.get('/config', async (_req, res: Response): Promise<void> => {
  const configs = await prisma.systemConfig.findMany();
  const result: Record<string, string> = {};
  for (const c of configs) result[c.key] = c.value;
  res.json({ success: true, data: result });
});

router.put('/config', async (req: AuthRequest, res: Response): Promise<void> => {
  const updates = req.body as Record<string, string>;
  for (const [key, value] of Object.entries(updates)) {
    await prisma.systemConfig.upsert({
      where: { key },
      update: { value, updatedBy: req.user!.id },
      create: { key, value, updatedBy: req.user!.id },
    });
  }
  await createAuditLog({
    category: AuditCategory.SYSTEM,
    event: 'CONFIG_UPDATED',
    userId: req.user!.id,
    description: `Оновлено системні налаштування: ${Object.keys(updates).join(', ')}`,
  });

  // Restart Telegram bot if telegram settings changed
  const telegramKeys = ['telegram.bot_token', 'telegram.group_chat_id'];
  if (Object.keys(updates).some(k => telegramKeys.includes(k))) {
    await initTelegramBot();
  }

  res.json({ success: true, message: 'Налаштування збережено' });
});

// Test Email
router.post('/test/email', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { host, port, user, pass, from, secure, to } = req.body;
    if (host) {
      const updates: Record<string, string> = {
        'smtp.host': host,
        'smtp.port': String(port || 587),
        'smtp.user': user || '',
        'smtp.pass': pass || '',
        'smtp.from': from || 'DutyShift Portal <noreply@dutyshift.local>',
        'smtp.secure': String(secure === true || secure === 'true'),
      };
      for (const [key, value] of Object.entries(updates)) {
        await prisma.systemConfig.upsert({
          where: { key },
          update: { value, updatedBy: req.user!.id },
          create: { key, value, updatedBy: req.user!.id },
        });
      }
    }
    const recipient = to || req.user!.email;
    await emailService.sendTestEmail(recipient);
    res.json({ success: true, message: `Тестовий лист надіслано на ${recipient}` });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, message: error.message });
  }
});

// Test Telegram
router.post('/test/telegram', async (_req, res: Response): Promise<void> => {
  try {
    // Ensure bot is running with latest config from DB
    if (!telegramService.isRunning()) {
      await initTelegramBot();
    }
    if (!telegramService.isRunning()) {
      res.status(400).json({ success: false, message: 'Telegram не налаштований. Спочатку збережіть токен бота та ID чату.' });
      return;
    }
    await telegramService.sendTestMessage();
    res.json({ success: true, message: 'Тестове повідомлення надіслано' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, message: error.message });
  }
});

// Telegram bot status
router.get('/telegram-status', async (_req, res: Response): Promise<void> => {
  try {
    const running = telegramService.isRunning();
    if (!running) {
      res.json({ success: true, running: false, botInfo: null });
      return;
    }
    const botInfo = await telegramService.getBotInfo();
    res.json({ success: true, running: true, botInfo });
  } catch (err: unknown) {
    const error = err as Error;
    res.json({ success: true, running: false, error: error.message });
  }
});

// Call logs
router.get('/calls', async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 50;
  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    prisma.callLog.findMany({
      include: { routedUser: { select: { fullName: true, phone: true } } },
      orderBy: { timestamp: 'desc' },
      skip,
      take: limit,
    }),
    prisma.callLog.count(),
  ]);

  res.json({ success: true, data, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// Backup list
router.get('/backups', async (_req, res: Response): Promise<void> => {
  const backupDir = process.env.BACKUP_DIR || '/backups';
  try {
    const files = fs.existsSync(backupDir)
      ? fs.readdirSync(backupDir)
          .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.sql'))
          .map((f) => {
            const stat = fs.statSync(path.join(backupDir, f));
            return { name: f, size: stat.size, createdAt: stat.mtime };
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      : [];
    res.json({ success: true, data: files });
  } catch {
    res.json({ success: true, data: [] });
  }
});

// Generate backup
router.post('/backups/generate', async (_req, res: Response): Promise<void> => {
  res.json({ success: true, message: 'Резервну копію заплановано' });
});

export { router as adminRouter };
