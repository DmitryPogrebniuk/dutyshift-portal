import { prisma } from '../../config/prisma';
import { ScheduleStatus } from '@prisma/client';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { notificationService } from '../notifications/notification.service';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend, getDay } from 'date-fns';

export const scheduleService = {
  async getMonth(year: number, month: number) {
    const start = startOfMonth(new Date(year, month - 1, 1));
    const end = endOfMonth(start);

    const schedules = await prisma.schedule.findMany({
      where: { date: { gte: start, lte: end } },
      include: { user: true },
      orderBy: { date: 'asc' },
    });

    return schedules;
  },

  async getEntry(id: string) {
    return prisma.schedule.findUnique({ where: { id }, include: { user: true } });
  },

  async assign(userId: string, date: Date, isPrimary: boolean, adminId: string) {
    const dateOnly = new Date(format(date, 'yyyy-MM-dd'));

    const existing = await prisma.schedule.findFirst({
      where: { date: dateOnly, isPrimary, userId },
    });

    if (existing) {
      return prisma.schedule.update({
        where: { id: existing.id },
        data: { userId, updatedBy: adminId },
        include: { user: true },
      });
    }

    const entry = await prisma.schedule.create({
      data: {
        userId,
        date: dateOnly,
        isPrimary,
        status: ScheduleStatus.PENDING,
        createdBy: adminId,
        updatedBy: adminId,
      },
      include: { user: true },
    });

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_ASSIGNED',
      userId: adminId,
      description: `Призначено чергування: ${entry.user.fullName} на ${format(date, 'dd.MM.yyyy')}`,
    });

    return entry;
  },

  async swap(date1: Date, date2: Date, adminId: string) {
    const d1 = new Date(format(date1, 'yyyy-MM-dd'));
    const d2 = new Date(format(date2, 'yyyy-MM-dd'));

    const [entry1, entry2] = await Promise.all([
      prisma.schedule.findFirst({ where: { date: d1, isPrimary: true } }),
      prisma.schedule.findFirst({ where: { date: d2, isPrimary: true } }),
    ]);

    if (!entry1 || !entry2) {
      throw Object.assign(new Error('Один або обидва дні не заповнені'), { status: 400 });
    }

    await prisma.$transaction([
      prisma.schedule.update({
        where: { id: entry1.id },
        data: { userId: entry2.userId, updatedBy: adminId },
      }),
      prisma.schedule.update({
        where: { id: entry2.id },
        data: { userId: entry1.userId, updatedBy: adminId },
      }),
    ]);

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_SWAPPED',
      userId: adminId,
      description: `Обмін чергуваннями: ${format(d1, 'dd.MM.yyyy')} ↔ ${format(d2, 'dd.MM.yyyy')}`,
    });
  },

  async remove(id: string, adminId: string) {
    const entry = await prisma.schedule.findUnique({ where: { id }, include: { user: true } });
    if (!entry) throw Object.assign(new Error('Запис не знайдено'), { status: 404 });

    await prisma.schedule.delete({ where: { id } });

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_REMOVED',
      userId: adminId,
      description: `Видалено чергування: ${entry.user.fullName} на ${format(entry.date, 'dd.MM.yyyy')}`,
    });
  },

  async confirm(id: string, userId: string) {
    const entry = await prisma.schedule.findUnique({ where: { id }, include: { user: true } });
    if (!entry) throw Object.assign(new Error('Запис не знайдено'), { status: 404 });
    if (entry.userId !== userId) throw Object.assign(new Error('Недостатньо прав'), { status: 403 });

    const updated = await prisma.schedule.update({
      where: { id },
      data: { status: ScheduleStatus.CONFIRMED, confirmedAt: new Date() },
      include: { user: true },
    });

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_CONFIRMED',
      userId,
      description: `Підтверджено чергування на ${format(entry.date, 'dd.MM.yyyy')}`,
    });

    return updated;
  },

  async reject(id: string, userId: string) {
    const entry = await prisma.schedule.findUnique({ where: { id }, include: { user: true } });
    if (!entry) throw Object.assign(new Error('Запис не знайдено'), { status: 404 });
    if (entry.userId !== userId) throw Object.assign(new Error('Недостатньо прав'), { status: 403 });

    const updated = await prisma.schedule.update({
      where: { id },
      data: { status: ScheduleStatus.REJECTED },
      include: { user: true },
    });

    await notificationService.notifyAdminScheduleRejected(entry);

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_REJECTED',
      userId,
      description: `Відхилено чергування на ${format(entry.date, 'dd.MM.yyyy')}`,
    });

    return updated;
  },

  async getCurrentDuty(): Promise<{ primary?: any; backup?: any }> {
    const today = new Date();
    const dateOnly = new Date(format(today, 'yyyy-MM-dd'));

    const [primary, backup] = await Promise.all([
      prisma.schedule.findFirst({
        where: { date: dateOnly, isPrimary: true },
        include: { user: true },
      }),
      prisma.schedule.findFirst({
        where: { date: dateOnly, isPrimary: false },
        include: { user: true },
      }),
    ]);

    return { primary, backup };
  },

  async generateRoundRobin(year: number, month: number, adminId: string): Promise<void> {
    const start = startOfMonth(new Date(year, month - 1, 1));
    const end = endOfMonth(start);
    const days = eachDayOfInterval({ start, end });

    const activeUsers = await prisma.user.findMany({
      where: { isActive: true, role: { in: ['DUTY', 'ADMIN'] } },
      orderBy: { lastName: 'asc' },
    });

    if (activeUsers.length === 0) {
      throw Object.assign(new Error('Немає активних чергових'), { status: 400 });
    }

    const threeMonthsAgo = new Date(year, month - 4, 1);
    const shiftCounts: Record<string, number> = {};

    for (const user of activeUsers) {
      const count = await prisma.schedule.count({
        where: {
          userId: user.id,
          date: { gte: threeMonthsAgo, lt: start },
          isPrimary: true,
        },
      });
      shiftCounts[user.id] = count;
    }

    const blockedDates = await prisma.blockedDate.findMany({
      where: {
        isApproved: true,
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });

    const isBlocked = (userId: string, date: Date): boolean => {
      const dateStr = format(date, 'yyyy-MM-dd');
      return blockedDates.some((bd) => {
        const start = format(bd.startDate, 'yyyy-MM-dd');
        const end = format(bd.endDate, 'yyyy-MM-dd');
        return bd.userId === userId && dateStr >= start && dateStr <= end;
      });
    };

    const assignedThisMonth: Record<string, number> = {};
    for (const user of activeUsers) assignedThisMonth[user.id] = 0;

    const assignments: { userId: string; date: Date }[] = [];

    for (const day of days) {
      const availableUsers = activeUsers.filter((u) => !isBlocked(u.id, day));
      if (availableUsers.length === 0) continue;

      availableUsers.sort((a, b) => {
        const totalA = (shiftCounts[a.id] || 0) + (assignedThisMonth[a.id] || 0);
        const totalB = (shiftCounts[b.id] || 0) + (assignedThisMonth[b.id] || 0);
        return totalA - totalB;
      });

      const chosen = availableUsers[0];
      assignments.push({ userId: chosen.id, date: day });
      shiftCounts[chosen.id] = (shiftCounts[chosen.id] || 0) + 1;
      assignedThisMonth[chosen.id] = (assignedThisMonth[chosen.id] || 0) + 1;
    }

    // Check 30% threshold
    const totalDays = assignments.length;
    const warningThreshold = 0.3;
    for (const user of activeUsers) {
      const userCount = assignedThisMonth[user.id] || 0;
      if (userCount / totalDays > warningThreshold) {
        await createAuditLog({
          level: AuditLevel.WARNING,
          category: AuditCategory.SCHEDULE,
          event: 'SCHEDULE_IMBALANCE_WARNING',
          userId: adminId,
          description: `Увага: ${user.fullName} призначено ${userCount}/${totalDays} змін (${Math.round(userCount/totalDays*100)}%)`,
        });
      }
    }

    // Delete existing schedule for the month
    await prisma.schedule.deleteMany({
      where: { date: { gte: start, lte: end } },
    });

    // Bulk create
    await prisma.schedule.createMany({
      data: assignments.map(({ userId, date }) => ({
        userId,
        date: new Date(format(date, 'yyyy-MM-dd')),
        isPrimary: true,
        status: ScheduleStatus.PENDING,
        createdBy: adminId,
        updatedBy: adminId,
      })),
    });

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.SCHEDULE,
      event: 'SCHEDULE_GENERATED',
      userId: adminId,
      description: `Згенеровано розклад на ${month}/${year}: ${assignments.length} змін`,
    });

    await notificationService.sendScheduleNotifications(year, month);
  },

  async addNote(id: string, notes: string, userId: string) {
    return prisma.schedule.update({
      where: { id },
      data: { notes },
      include: { user: true },
    });
  },

  async getBlockedDates(userId?: string) {
    return prisma.blockedDate.findMany({
      where: userId ? { userId } : {},
      include: { user: { select: { fullName: true, color: true } } },
      orderBy: { startDate: 'asc' },
    });
  },

  async requestBlockedDate(
    userId: string,
    startDate: Date,
    endDate: Date,
    reason: string
  ) {
    return prisma.blockedDate.create({
      data: { userId, startDate, endDate, reason },
    });
  },

  async approveBlockedDate(id: string, adminId: string) {
    const bd = await prisma.blockedDate.update({
      where: { id },
      data: { isApproved: true, approvedAt: new Date(), approvedBy: adminId },
      include: { user: true },
    });

    await createAuditLog({
      category: AuditCategory.SCHEDULE,
      event: 'BLOCKED_DATE_APPROVED',
      userId: adminId,
      description: `Затверджено заблоковані дати: ${bd.user.fullName}`,
    });

    return bd;
  },
};
