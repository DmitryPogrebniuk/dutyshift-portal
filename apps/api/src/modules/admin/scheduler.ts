import cron from 'node-cron';
import { notificationService } from '../notifications/notification.service';
import { prisma } from '../../config/prisma';
import { logger } from '../../config/logger';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { emailService } from '../notifications/email.service';

export const initScheduler = (): void => {
  // Morning reminder — every day at 07:00 Kyiv time
  cron.schedule('0 7 * * *', async () => {
    logger.info('Running morning reminder job');
    try {
      await notificationService.sendMorningReminders();
    } catch (err: unknown) {
      logger.error('Morning reminder failed', { error: (err as Error).message });
    }
  }, { timezone: 'Europe/Kiev' });

  // Monthly schedule notification — 25th of each month at 09:00
  cron.schedule('0 9 25 * *', async () => {
    logger.info('Running monthly schedule notification job');
    const now = new Date();
    const nextMonth = now.getMonth() === 11 ? 1 : now.getMonth() + 2;
    const nextYear = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
    try {
      await notificationService.sendScheduleNotifications(nextYear, nextMonth);
    } catch (err: unknown) {
      logger.error('Monthly schedule notification failed', { error: (err as Error).message });
    }
  }, { timezone: 'Europe/Kiev' });

  // Audit log cleanup — daily at 03:30
  cron.schedule('30 3 * * *', async () => {
    logger.info('Running audit log cleanup job');
    try {
      const retentionDays = parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || '90');
      const cutoff = new Date(Date.now() - retentionDays * 86400000);
      const result = await prisma.auditLog.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      logger.info(`Cleaned up ${result.count} old audit log entries`);
    } catch (err: unknown) {
      logger.error('Audit log cleanup failed', { error: (err as Error).message });
    }
  });

  logger.info('✅ Scheduler initialized');
};
