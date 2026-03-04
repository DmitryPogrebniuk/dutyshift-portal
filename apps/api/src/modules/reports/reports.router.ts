import { Router, Response } from 'express';
import { authenticate, requireRole, AuthRequest } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { UserRole } from '@prisma/client';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { uk } from 'date-fns/locale';
import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';

const router = Router();
router.use(authenticate);
router.use(requireRole(UserRole.ADMIN, UserRole.SUPERADMIN));

router.get('/shifts', async (req: AuthRequest, res: Response): Promise<void> => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();
  const month = parseInt(req.query.month as string) || new Date().getMonth() + 1;
  const start = startOfMonth(new Date(year, month - 1, 1));
  const end = endOfMonth(start);

  const schedules = await prisma.schedule.findMany({
    where: { date: { gte: start, lte: end }, isPrimary: true },
    include: { user: true },
    orderBy: { date: 'asc' },
  });

  const byUser: Record<string, { user: any; count: number; dates: string[] }> = {};
  for (const s of schedules) {
    const uid = s.userId;
    if (!byUser[uid]) byUser[uid] = { user: s.user, count: 0, dates: [] };
    byUser[uid].count++;
    byUser[uid].dates.push(format(s.date, 'dd.MM.yyyy'));
  }

  res.json({
    success: true,
    data: {
      month: format(start, 'LLLL yyyy', { locale: uk }),
      totalDays: schedules.length,
      byUser: Object.values(byUser).sort((a, b) => b.count - a.count),
    },
  });
});

router.get('/calls', async (req: AuthRequest, res: Response): Promise<void> => {
  const from = req.query.from ? new Date(req.query.from as string) : new Date(Date.now() - 30 * 86400000);
  const to = req.query.to ? new Date(req.query.to as string) : new Date();

  const calls = await prisma.callLog.findMany({
    where: { timestamp: { gte: from, lte: to } },
    include: { routedUser: { select: { fullName: true } } },
    orderBy: { timestamp: 'asc' },
  });

  const byUser: Record<string, number> = {};
  const byHour: number[] = new Array(24).fill(0);
  const byDay: Record<string, number> = {};

  for (const c of calls) {
    if (c.routedUser) {
      byUser[c.routedUser.fullName] = (byUser[c.routedUser.fullName] || 0) + 1;
    }
    byHour[c.timestamp.getHours()]++;
    const dayKey = format(c.timestamp, 'EEE', { locale: uk });
    byDay[dayKey] = (byDay[dayKey] || 0) + 1;
  }

  res.json({
    success: true,
    data: {
      total: calls.length,
      fallbacks: calls.filter((c) => c.isFallback).length,
      byUser,
      byHour,
      byDay,
    },
  });
});

router.get('/shifts/export', async (req: AuthRequest, res: Response): Promise<void> => {
  const year = parseInt(req.query.year as string) || new Date().getFullYear();
  const month = parseInt(req.query.month as string) || new Date().getMonth() + 1;
  const fmt = (req.query.format as string) || 'xlsx';
  const start = startOfMonth(new Date(year, month - 1, 1));
  const end = endOfMonth(start);
  const monthLabel = format(start, 'LLLL yyyy', { locale: uk });

  const schedules = await prisma.schedule.findMany({
    where: { date: { gte: start, lte: end } },
    include: { user: true },
    orderBy: [{ date: 'asc' }, { isPrimary: 'desc' }],
  });

  if (fmt === 'pdf') {
    const doc = new PDFDocument({ margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="schedule-${year}-${month}.pdf"`);
    doc.pipe(res);

    doc.fontSize(18).text('DutyShift Portal — Уніка Україна', { align: 'center' });
    doc.fontSize(14).text(`Розклад чергувань: ${monthLabel}`, { align: 'center' });
    doc.moveDown();

    for (const s of schedules) {
      doc
        .fontSize(11)
        .text(`${format(s.date, 'dd.MM.yyyy')} — ${s.user.fullName} (${s.isPrimary ? 'Черговий' : 'Резерв'}) [${s.status}]`);
    }

    doc.end();
    return;
  }

  if (fmt === 'csv') {
    const rows = schedules.map((s) => [
      format(s.date, 'dd.MM.yyyy'),
      s.user.fullName,
      s.user.phone,
      s.isPrimary ? 'Черговий' : 'Резерв',
      s.status,
    ]);
    const csv = [['Дата', 'ПІБ', 'Телефон', 'Роль', 'Статус'], ...rows]
      .map((r) => r.map((v) => `"${v}"`).join(','))
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="schedule-${year}-${month}.csv"`);
    res.send('\uFEFF' + csv);
    return;
  }

  // XLSX
  const wsData = [
    ['Дата', 'ПІБ', 'Телефон', 'Роль', 'Статус'],
    ...schedules.map((s) => [
      format(s.date, 'dd.MM.yyyy'),
      s.user.fullName,
      s.user.phone,
      s.isPrimary ? 'Черговий' : 'Резерв',
      s.status,
    ]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Розклад');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="schedule-${year}-${month}.xlsx"`);
  res.send(buf);
});

export { router as reportsRouter };
