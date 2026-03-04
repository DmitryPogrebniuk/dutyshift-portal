import nodemailer from 'nodemailer';
import { config } from '../../config';
import { prisma } from '../../config/prisma';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';

// Build transporter from DB config (falls back to env vars)
async function getTransporter() {
  const dbConfigs = await prisma.systemConfig.findMany({
    where: { key: { in: ['smtp.host', 'smtp.port', 'smtp.user', 'smtp.pass', 'smtp.from', 'smtp.secure'] } },
  });
  const db: Record<string, string> = {};
  for (const c of dbConfigs) db[c.key] = c.value;

  const host = db['smtp.host'] || config.smtp.host;
  const port = parseInt(db['smtp.port'] || String(config.smtp.port));
  const user = db['smtp.user'] || config.smtp.user;
  const pass = db['smtp.pass'] || config.smtp.pass;
  const secure = db['smtp.secure'] ? db['smtp.secure'] === 'true' : config.smtp.secure;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user ? { user, pass } : undefined,
    tls: { rejectUnauthorized: false },
  });
}

async function getFromAddress() {
  const row = await prisma.systemConfig.findUnique({ where: { key: 'smtp.from' } });
  return row?.value || config.smtp.from;
}

const sendMail = async (to: string, subject: string, html: string): Promise<void> => {
  try {
    const transporter = await getTransporter();
    const from = await getFromAddress();
    await transporter.sendMail({ from, to, subject, html });
    await createAuditLog({
      category: AuditCategory.EMAIL,
      event: 'EMAIL_SENT',
      description: `Email надіслано на: ${to} (${subject})`,
    });
  } catch (err: unknown) {
    const error = err as Error;
    await createAuditLog({
      level: AuditLevel.ERROR,
      category: AuditCategory.EMAIL,
      event: 'EMAIL_FAILED',
      description: `Помилка відправки email на ${to}: ${error.message}`,
    });
    throw err;
  }
};

const baseTemplate = (content: string) => `
<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: Arial, sans-serif; background: #f5f7fa; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 32px auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.1); }
    .header { background: #004990; padding: 24px 32px; }
    .header h1 { color: #fff; margin: 0; font-size: 20px; }
    .header p { color: #a0c4ff; margin: 4px 0 0; font-size: 13px; }
    .body { padding: 32px; color: #333; line-height: 1.6; }
    .btn { display: inline-block; background: #004990; color: #fff !important; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-weight: bold; margin: 16px 0; }
    .footer { background: #f5f7fa; padding: 16px 32px; font-size: 12px; color: #888; text-align: center; }
    .badge { display: inline-block; background: #e8f0fe; color: #004990; padding: 4px 12px; border-radius: 20px; font-weight: bold; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>DutyShift Portal</h1>
      <p>Уніка Україна — Департамент ІТ-безпеки</p>
    </div>
    <div class="body">${content}</div>
    <div class="footer">Цей лист згенерований автоматично системою DutyShift Portal. Не відповідайте на нього.</div>
  </div>
</body>
</html>`;

export const emailService = {
  async sendInvitation(email: string, token: string): Promise<void> {
    const link = `${config.frontendUrl}/register?token=${token}`;
    const html = baseTemplate(`
      <h2>Вас запрошено до DutyShift Portal</h2>
      <p>Ви отримали це запрошення, оскільки вас було додано до системи управління черговими змінами ІТ-безпеки компанії Уніка Україна.</p>
      <p>Для завершення реєстрації перейдіть за посиланням:</p>
      <a href="${link}" class="btn">Завершити реєстрацію</a>
      <p style="color:#888;font-size:13px;">Посилання дійсне 72 години. Якщо ви не очікували цього листа — проігноруйте його.</p>
    `);
    await sendMail(email, 'Запрошення до DutyShift Portal', html);
  },

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const link = `${config.frontendUrl}/reset-password?token=${token}`;
    const html = baseTemplate(`
      <h2>Скидання пароля</h2>
      <p>Ми отримали запит на скидання пароля для вашого акаунта в DutyShift Portal.</p>
      <a href="${link}" class="btn">Встановити новий пароль</a>
      <p style="color:#888;font-size:13px;">Посилання дійсне 2 години. Якщо ви не запитували скидання — проігноруйте цей лист.</p>
    `);
    await sendMail(email, 'Скидання пароля — DutyShift Portal', html);
  },

  async sendMorningReminder(email: string, name: string, date: string): Promise<void> {
    const html = baseTemplate(`
      <h2>🟢 Нагадування про чергування</h2>
      <p>Привіт, <strong>${name}</strong>!</p>
      <p>Сьогодні, <span class="badge">${date}</span>, ви чергуєте.</p>
      <p>Переконайтесь, що ваш телефон увімкнений та доступний для прийняття дзвінків.</p>
    `);
    await sendMail(email, `Нагадування: сьогодні ви чергуєте — ${date}`, html);
  },

  async sendMonthlySchedule(
    email: string,
    name: string,
    month: string,
    shifts: { date: string; isPrimary: boolean }[]
  ): Promise<void> {
    const shiftRows = shifts
      .map((s) => `<tr><td style="padding:8px 12px;">${s.date}</td><td style="padding:8px 12px;">${s.isPrimary ? '🟢 Черговий' : '🔵 Резерв'}</td></tr>`)
      .join('');

    const html = baseTemplate(`
      <h2>Розклад на ${month}</h2>
      <p>Привіт, <strong>${name}</strong>!</p>
      <p>Ваш розклад чергувань на наступний місяць:</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;">
        <thead><tr style="background:#f0f4f8;"><th style="padding:8px 12px;text-align:left;">Дата</th><th style="padding:8px 12px;text-align:left;">Роль</th></tr></thead>
        <tbody>${shiftRows}</tbody>
      </table>
      <p>Будь ласка, підтвердіть або відхиліть свої зміни в системі.</p>
    `);
    await sendMail(email, `Розклад чергувань на ${month}`, html);
  },

  async sendCallNotification(email: string, name: string, callingNumber: string, timestamp: string): Promise<void> {
    const html = baseTemplate(`
      <h2>📞 Вхідний дзвінок маршрутизовано</h2>
      <p>Привіт, <strong>${name}</strong>!</p>
      <p>На вас переведено вхідний дзвінок:</p>
      <p><strong>Від:</strong> ${callingNumber}<br><strong>Час:</strong> ${timestamp}</p>
    `);
    await sendMail(email, 'Вхідний дзвінок — DutyShift Portal', html);
  },

  async sendScheduleRejectedToAdmin(
    adminEmail: string,
    dutyName: string,
    date: string
  ): Promise<void> {
    const html = baseTemplate(`
      <h2>⚠️ Відхилено чергування</h2>
      <p><strong>${dutyName}</strong> відхилив/ла чергування на <span class="badge">${date}</span>.</p>
      <p>Необхідна ручна заміна. Перейдіть до системи для призначення.</p>
    `);
    await sendMail(adminEmail, `Відхилено чергування: ${dutyName} — ${date}`, html);
  },

  async testConnection(): Promise<void> {
    const transporter = await getTransporter();
    await transporter.verify();
  },

  async sendTestEmail(to: string): Promise<void> {
    const html = baseTemplate(`
      <h2>Тестовий лист</h2>
      <p>Налаштування Email успішно перевірено. SMTP з'єднання працює коректно.</p>
    `);
    await sendMail(to, 'Тестовий лист — DutyShift Portal', html);
  },
};
