import { prisma } from '../../config/prisma';
import { emailService } from './email.service';
import { telegramService } from './telegram.service';
import { format } from 'date-fns';
import { uk } from 'date-fns/locale';
import { UserRole } from '@prisma/client';

export const notificationService = {
  async sendScheduleNotifications(year: number, month: number): Promise<void> {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);

    const schedules = await prisma.schedule.findMany({
      where: { date: { gte: start, lte: end } },
      include: { user: true },
    });

    const byUser: Record<string, typeof schedules> = {};
    for (const s of schedules) {
      if (!byUser[s.userId]) byUser[s.userId] = [];
      byUser[s.userId].push(s);
    }

    const monthName = format(start, 'LLLL yyyy', { locale: uk });

    for (const [_userId, userSchedules] of Object.entries(byUser)) {
      const user = userSchedules[0].user;
      if (!user.isActive) continue;

      const shifts = userSchedules
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .map((s) => ({
          date: format(s.date, 'dd.MM.yyyy (EEEE)', { locale: uk }),
          isPrimary: s.isPrimary,
        }));

      try {
        await emailService.sendMonthlySchedule(user.email, user.firstName, monthName, shifts);
      } catch (_err) {
        // continue sending to others
      }

      if (user.telegramId) {
        const shiftList = shifts.map((s) => `• ${s.date} — ${s.isPrimary ? 'Черговий' : 'Резерв'}`).join('\n');
        try {
          await telegramService.sendToUser(
            user.telegramId,
            `📅 Розклад чергувань на ${monthName}:\n\n${shiftList}`
          );
        } catch (_err) {
          // continue
        }
      }
    }
  },

  async notifyAdminScheduleRejected(entry: { user: { fullName: string }; date: Date }): Promise<void> {
    const admins = await prisma.user.findMany({
      where: { role: { in: [UserRole.ADMIN, UserRole.SUPERADMIN] }, isActive: true },
    });

    const dateStr = format(entry.date, 'dd.MM.yyyy');

    for (const admin of admins) {
      try {
        await emailService.sendScheduleRejectedToAdmin(admin.email, entry.user.fullName, dateStr);
      } catch (_err) {
        // continue
      }

      if (admin.telegramId) {
        try {
          await telegramService.sendToUser(
            admin.telegramId,
            `⚠️ ${entry.user.fullName} відхилив/ла чергування на ${dateStr}. Потрібна заміна.`
          );
        } catch (_err) {
          // continue
        }
      }
    }
  },

  async sendMorningReminders(): Promise<void> {
    const today = new Date();
    const dateStr = format(today, 'yyyy-MM-dd');
    const dateOnly = new Date(dateStr);

    const primary = await prisma.schedule.findFirst({
      where: { date: dateOnly, isPrimary: true },
      include: { user: true },
    });

    if (primary?.user) {
      const displayDate = format(dateOnly, 'dd.MM.yyyy (EEEE)', { locale: uk });
      try {
        await emailService.sendMorningReminder(
          primary.user.email,
          primary.user.firstName,
          displayDate
        );
      } catch (_err) {}

      await telegramService.sendMorningAnnouncement(
        primary.user.fullName,
        primary.user.phone ?? ''
      );
    }
  },
};
