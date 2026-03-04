import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/prisma';
import { config } from '../../config';
import { emailService } from '../notifications/email.service';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export const authService = {
  async login(email: string, password: string, ip: string): Promise<TokenPair> {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.isActive) {
      await createAuditLog({
        level: AuditLevel.WARNING,
        category: AuditCategory.AUTH,
        event: 'LOGIN_FAILED',
        ip,
        description: `Невдала спроба входу: ${email}`,
      });
      throw Object.assign(new Error('Невірний email або пароль'), { status: 401 });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await createAuditLog({
        level: AuditLevel.WARNING,
        category: AuditCategory.AUTH,
        event: 'LOGIN_FAILED',
        userId: user.id,
        ip,
        description: `Невірний пароль для: ${email}`,
      });
      throw Object.assign(new Error('Невірний email або пароль'), { status: 401 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.AUTH,
      event: 'LOGIN_SUCCESS',
      userId: user.id,
      ip,
      description: `Вхід в систему: ${user.fullName}`,
    });

    return generateTokens(user.id, user.email, user.role, user.fullName);
  },

  async refresh(refreshToken: string, ip: string): Promise<TokenPair> {
    try {
      const payload = jwt.verify(refreshToken, config.jwt.refreshSecret) as {
        sub: string;
        email: string;
        role: string;
        fullName: string;
      };

      const user = await prisma.user.findUnique({
        where: { id: payload.sub, isActive: true },
      });

      if (!user) {
        throw new Error('User not found');
      }

      await createAuditLog({
        level: AuditLevel.INFO,
        category: AuditCategory.AUTH,
        event: 'TOKEN_REFRESH',
        userId: user.id,
        ip,
        description: `Оновлення токену: ${user.email}`,
      });

      return generateTokens(user.id, user.email, user.role, user.fullName);
    } catch {
      throw Object.assign(new Error('Невалідний refresh token'), { status: 401 });
    }
  },

  async logout(userId: string, ip: string): Promise<void> {
    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.AUTH,
      event: 'LOGOUT',
      userId,
      ip,
      description: `Вихід з системи`,
    });
  },

  async createInvitation(
    email: string,
    adminId: string,
    extra?: { firstName?: string; lastName?: string; middleName?: string; phone?: string; position?: string; role?: string; color?: string }
  ): Promise<string> {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw Object.assign(new Error('Користувач з таким email вже існує'), { status: 409 });
    }

    const token = uuidv4();
    const expiry = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const firstName = extra?.firstName || '';
    const lastName = extra?.lastName || '';
    const fullName = [lastName, firstName, extra?.middleName].filter(Boolean).join(' ') || '';

    await prisma.user.create({
      data: {
        email,
        passwordHash: '',
        firstName,
        lastName,
        middleName: extra?.middleName || '',
        fullName,
        position: extra?.position || '',
        // Use null for phone to avoid unique constraint on empty string
        phone: extra?.phone || null as unknown as string,
        role: (extra?.role as any) || undefined,
        color: extra?.color || '#004990',
        invitationToken: token,
        invitationExpiry: expiry,
        isActive: false,
      },
    });

    await emailService.sendInvitation(email, token);

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.USERS,
      event: 'INVITATION_SENT',
      userId: adminId,
      description: `Надіслано запрошення на: ${email}`,
    });

    return token;
  },

  async completeRegistration(data: {
    token: string;
    firstName: string;
    lastName: string;
    middleName: string;
    position: string;
    phone: string;
    password: string;
    color: string;
  }): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { invitationToken: data.token },
    });

    if (!user || !user.invitationExpiry || user.invitationExpiry < new Date()) {
      throw Object.assign(new Error('Токен запрошення недійсний або прострочений'), { status: 400 });
    }

    const existingPhone = await prisma.user.findFirst({
      where: { phone: data.phone, id: { not: user.id } },
    });
    if (existingPhone) {
      throw Object.assign(new Error('Телефон вже використовується'), { status: 409 });
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const fullName = `${data.lastName} ${data.firstName} ${data.middleName}`.trim();

    await prisma.user.update({
      where: { id: user.id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        middleName: data.middleName,
        fullName,
        position: data.position,
        phone: data.phone,
        passwordHash,
        color: data.color,
        invitationToken: null,
        invitationExpiry: null,
        isActive: true,
      },
    });

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.USERS,
      event: 'REGISTRATION_COMPLETE',
      userId: user.id,
      description: `Реєстрація завершена: ${fullName}`,
    });
  },

  async requestPasswordReset(email: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { email, isActive: true } });
    if (!user) return;

    const token = uuidv4();
    const expiry = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: token, passwordResetExpiry: expiry },
    });

    await emailService.sendPasswordReset(email, token);

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.AUTH,
      event: 'PASSWORD_RESET_REQUESTED',
      userId: user.id,
      description: `Запит на скидання пароля: ${email}`,
    });
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const user = await prisma.user.findFirst({
      where: { passwordResetToken: token },
    });

    if (!user || !user.passwordResetExpiry || user.passwordResetExpiry < new Date()) {
      throw Object.assign(new Error('Токен скидання пароля недійсний або прострочений'), { status: 400 });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, passwordResetToken: null, passwordResetExpiry: null },
    });

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.AUTH,
      event: 'PASSWORD_RESET_COMPLETE',
      userId: user.id,
      description: `Пароль успішно скинуто`,
    });
  },
};

function generateTokens(
  userId: string,
  email: string,
  role: string,
  fullName: string
): TokenPair {
  const accessToken = jwt.sign(
    { sub: userId, email, role, fullName },
    config.jwt.accessSecret,
    { expiresIn: config.jwt.accessExpiresIn as jwt.SignOptions['expiresIn'] }
  );

  const refreshToken = jwt.sign(
    { sub: userId, email, role, fullName },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpiresIn as jwt.SignOptions['expiresIn'] }
  );

  return { accessToken, refreshToken };
}
