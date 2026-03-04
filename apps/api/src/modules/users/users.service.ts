import { prisma } from '../../config/prisma';
import { DutyAvailabilityStatus, UserRole } from '@prisma/client';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { emailService } from '../notifications/email.service';

export const usersService = {
  async getAll(includeInactive = false) {
    return prisma.user.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        middleName: true,
        fullName: true,
        position: true,
        phone: true,
        role: true,
        color: true,
        isActive: true,
        availabilityStatus: true,
        telegramId: true,
        telegramUsername: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  },

  async getById(id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        middleName: true,
        fullName: true,
        position: true,
        phone: true,
        role: true,
        color: true,
        isActive: true,
        availabilityStatus: true,
        telegramId: true,
        telegramUsername: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!user) throw Object.assign(new Error('Користувача не знайдено'), { status: 404 });
    return user;
  },

  async update(
    id: string,
    data: {
      firstName?: string;
      lastName?: string;
      middleName?: string;
      position?: string;
      phone?: string;
      role?: UserRole;
      color?: string;
      availabilityStatus?: DutyAvailabilityStatus;
    },
    adminId: string
  ) {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw Object.assign(new Error('Користувача не знайдено'), { status: 404 });

    if (data.phone) {
      const existingPhone = await prisma.user.findFirst({
        where: { phone: data.phone, id: { not: id } },
      });
      if (existingPhone) {
        throw Object.assign(new Error('Телефон вже використовується'), { status: 409 });
      }
    }

    const fullName = data.lastName || data.firstName || data.middleName
      ? `${data.lastName || user.lastName} ${data.firstName || user.firstName} ${data.middleName ?? user.middleName}`.trim()
      : undefined;

    const updated = await prisma.user.update({
      where: { id },
      data: { ...data, ...(fullName && { fullName }) },
    });

    await createAuditLog({
      category: AuditCategory.USERS,
      event: 'USER_UPDATED',
      userId: adminId,
      description: `Оновлено профіль: ${user.fullName}`,
      details: { targetUserId: id, changes: data },
    });

    return updated;
  },

  async setActive(id: string, isActive: boolean, adminId: string) {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw Object.assign(new Error('Користувача не знайдено'), { status: 404 });

    await prisma.user.update({ where: { id }, data: { isActive } });

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.USERS,
      event: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      userId: adminId,
      description: `${isActive ? 'Активовано' : 'Деактивовано'}: ${user.fullName}`,
      details: { targetUserId: id },
    });
  },

  async resetPassword(id: string, adminId: string) {
    const user = await prisma.user.findUnique({ where: { id, isActive: true } });
    if (!user) throw Object.assign(new Error('Користувача не знайдено'), { status: 404 });

    const { v4: uuidv4 } = await import('uuid');
    const token = uuidv4();
    const expiry = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id },
      data: { passwordResetToken: token, passwordResetExpiry: expiry },
    });

    await emailService.sendPasswordReset(user.email, token);

    await createAuditLog({
      category: AuditCategory.USERS,
      event: 'PASSWORD_RESET_BY_ADMIN',
      userId: adminId,
      description: `Скидання пароля для: ${user.fullName}`,
      details: { targetUserId: id },
    });
  },

  async updateAvailability(id: string, status: string) {
    await prisma.user.update({
      where: { id },
      data: { availabilityStatus: status as any },
    });
  },

  async getScheduleStats(userId: string) {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const count = await prisma.schedule.count({
      where: {
        userId,
        date: { gte: threeMonthsAgo },
        isPrimary: true,
      },
    });
    return { shiftsLast3Months: count };
  },
};
