import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { UserRole } from '@prisma/client';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};

    if (req.query.category) where.category = req.query.category;
    if (req.query.level) where.level = req.query.level;
    if (req.query.userId) where.userId = req.query.userId;
    if (req.query.search) {
      where.description = { contains: req.query.search as string, mode: 'insensitive' };
    }
    if (req.query.from || req.query.to) {
      where.createdAt = {
        ...(req.query.from ? { gte: new Date(req.query.from as string) } : {}),
        ...(req.query.to ? { lte: new Date(req.query.to as string) } : {}),
      };
    }

    const [data, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json({
      success: true,
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/export', requireRole(UserRole.ADMIN, UserRole.SUPERADMIN), async (req: AuthRequest, res: Response): Promise<void> => {
  const format = (req.query.format as string) || 'csv';

  const logs = await prisma.auditLog.findMany({
    include: { user: { select: { fullName: true } } },
    orderBy: { createdAt: 'desc' },
    take: 10000,
  });

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-log.json"');
    res.send(JSON.stringify(logs, null, 2));
    return;
  }

  const csvData = logs.map((l) => ({
    timestamp: l.createdAt.toISOString(),
    level: l.level,
    category: l.category,
    event: l.event,
    user: l.user?.fullName || '',
    ip: l.ip || '',
    description: l.description,
  }));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="audit-log.csv"');
  const header = 'Час,Рівень,Категорія,Подія,Користувач,IP,Опис\n';
  const rows = csvData
    .map((r) => `"${r.timestamp}","${r.level}","${r.category}","${r.event}","${r.user}","${r.ip}","${r.description.replace(/"/g, '""')}"`)
    .join('\n');
  res.send('\uFEFF' + header + rows);
});

export { router as auditRouter };
