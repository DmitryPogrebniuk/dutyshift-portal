import { Telegraf } from 'telegraf';
import { config } from '../../config';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { scheduleService } from '../schedule/schedule.service';
import { format } from 'date-fns';
import { uk } from 'date-fns/locale';

let bot: Telegraf | null = null;
let activeChatId = '';

export const getTelegramBot = (): Telegraf | null => bot;
export const isBotRunning = (): boolean => bot !== null;

/** Read telegram settings: DB takes priority over env */
async function getTelegramSettings(): Promise<{ botToken: string; groupChatId: string }> {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: ['telegram.bot_token', 'telegram.group_chat_id'] } },
  });
  const dbMap: Record<string, string> = {};
  for (const r of rows) dbMap[r.key] = r.value;

  return {
    botToken: dbMap['telegram.bot_token'] || config.telegram.botToken,
    groupChatId: dbMap['telegram.group_chat_id'] || config.telegram.groupChatId,
  };
}

/** Stop current bot instance gracefully */
export const stopTelegramBot = (): void => {
  if (bot) {
    try { bot.stop('RESTART'); } catch { /* ignore */ }
    bot = null;
    activeChatId = '';
  }
};

/** (Re)start the bot — reads config from DB first */
export const initTelegramBot = async (): Promise<void> => {
  stopTelegramBot();

  const { botToken, groupChatId } = await getTelegramSettings();

  if (!botToken) {
    console.warn('[Telegram] Bot token not configured — skipping init');
    return;
  }

  activeChatId = groupChatId;
  bot = new Telegraf(botToken);

  // /start
  bot.start(async (ctx) => {
    const telegramId = String(ctx.from.id);
    const user = await prisma.user.findFirst({ where: { telegramId } });

    if (user) {
      await ctx.reply(`Привіт, ${user.firstName}! 👋\nДоступні команди:\n/schedule — розклад\n/today — хто чергує сьогодні\n/status — змінити статус`);
    } else {
      await ctx.reply(
        `Привіт! Для прив'язки акаунта введіть команду:\n/link <ваш email>`
      );
    }
  });

  // /link
  bot.command('link', async (ctx) => {
    const args = ctx.message.text.split(' ');
    if (args.length < 2) {
      await ctx.reply('Використання: /link <email>');
      return;
    }
    const email = args[1].toLowerCase();
    const user = await prisma.user.findUnique({ where: { email, isActive: true } });

    if (!user) {
      await ctx.reply('Користувача з таким email не знайдено або акаунт неактивний.');
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        telegramId: String(ctx.from.id),
        telegramUsername: ctx.from.username || null,
      },
    });

    await ctx.reply(`✅ Акаунт успішно прив'язано! Привіт, ${user.firstName}!`);
  });

  // /today
  bot.command('today', async (ctx) => {
    const { primary, backup } = await scheduleService.getCurrentDuty();
    if (!primary) {
      await ctx.reply('Розклад на сьогодні не заповнений.');
      return;
    }
    let msg = `🟢 Сьогодні чергує: ${primary.user.fullName}\n📞 ${primary.user.phone}`;
    if (backup) {
      msg += `\n\n🔵 Резерв: ${backup.user.fullName}\n📞 ${backup.user.phone}`;
    }
    await ctx.reply(msg);
  });

  // /schedule
  bot.command('schedule', async (ctx) => {
    const telegramId = String(ctx.from.id);
    const user = await prisma.user.findFirst({ where: { telegramId } });

    if (!user) {
      await ctx.reply('Спочатку прив\'яжіть акаунт: /link <email>');
      return;
    }

    const now = new Date();
    const schedules = await prisma.schedule.findMany({
      where: {
        userId: user.id,
        date: { gte: now },
      },
      orderBy: { date: 'asc' },
      take: 10,
    });

    if (schedules.length === 0) {
      await ctx.reply('Найближчих чергувань не знайдено.');
      return;
    }

    const list = schedules
      .map((s) => `• ${format(s.date, 'dd.MM.yyyy (EE)', { locale: uk })} — ${s.isPrimary ? 'Черговий' : 'Резерв'} [${s.status}]`)
      .join('\n');

    await ctx.reply(`📅 Ваші найближчі чергування:\n\n${list}`);
  });

  // /status
  bot.command('status', async (ctx) => {
    const telegramId = String(ctx.from.id);
    const user = await prisma.user.findFirst({ where: { telegramId } });

    if (!user) {
      await ctx.reply('Спочатку прив\'яжіть акаунт: /link <email>');
      return;
    }

    await ctx.reply(
      `Ваш поточний статус: *${user.availabilityStatus}*\n\nЗмінити:\n/status\\_available — На зв'язку\n/status\\_busy — Зайнятий\n/status\\_unavailable — Тимчасово недоступний`,
      { parse_mode: 'Markdown' }
    );
  });

  bot.command('status_available', async (ctx) => updateStatus(ctx, 'AVAILABLE', 'На зв\'язку ✅'));
  bot.command('status_busy', async (ctx) => updateStatus(ctx, 'BUSY', 'Зайнятий 🔴'));
  bot.command('status_unavailable', async (ctx) => updateStatus(ctx, 'TEMPORARILY_UNAVAILABLE', 'Тимчасово недоступний ⚠️'));

  bot.launch().catch((err) => console.error('[Telegram] Bot launch error:', err));
  console.log('✅ Telegram bot started');
};

async function updateStatus(ctx: any, status: string, label: string): Promise<void> {
  const telegramId = String(ctx.from.id);
  const user = await prisma.user.findFirst({ where: { telegramId } });
  if (!user) {
    await ctx.reply('Спочатку прив\'яжіть акаунт: /link <email>');
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { availabilityStatus: status as any } });
  await ctx.reply(`Статус оновлено: ${label}`);
}

export const telegramService = {
  async sendToGroup(message: string): Promise<void> {
    if (!bot) return;
    const chatId = activeChatId;
    if (!chatId) return;
    try {
      await bot.telegram.sendMessage(chatId, message, {
        parse_mode: 'HTML',
      });
      await createAuditLog({
        category: AuditCategory.TELEGRAM,
        event: 'TELEGRAM_GROUP_MESSAGE',
        description: `Повідомлення в групу: ${message.substring(0, 100)}`,
      });
    } catch (err: unknown) {
      const error = err as Error;
      await createAuditLog({
        level: AuditLevel.ERROR,
        category: AuditCategory.TELEGRAM,
        event: 'TELEGRAM_SEND_FAILED',
        description: `Помилка Telegram: ${error.message}`,
      });
    }
  },

  async sendToUser(telegramId: string, message: string): Promise<void> {
    if (!bot) return;
    try {
      await bot.telegram.sendMessage(telegramId, message);
    } catch (err: unknown) {
      const error = err as Error;
      await createAuditLog({
        level: AuditLevel.ERROR,
        category: AuditCategory.TELEGRAM,
        event: 'TELEGRAM_USER_SEND_FAILED',
        description: `Помилка Telegram (user ${telegramId}): ${error.message}`,
      });
    }
  },

  async sendCallNotification(
    callingParty: string,
    routedTo: string,
    routedUserFullName: string
  ): Promise<void> {
    const message = `📞 Вхідний дзвінок на номер <b>${callingParty}</b>.\nПереведено на чергового: <b>${routedUserFullName}</b> (<code>${routedTo}</code>)`;
    await telegramService.sendToGroup(message);
  },

  async sendMorningAnnouncement(fullName: string, phone: string): Promise<void> {
    const message = `🟢 Сьогодні чергує: <b>${fullName}</b>, тел.: <code>${phone}</code>`;
    await telegramService.sendToGroup(message);
  },

  async sendBackupActivated(backupFullName: string): Promise<void> {
    const message = `⚠️ Резервний черговий <b>${backupFullName}</b> прийняв виклик`;
    await telegramService.sendToGroup(message);
  },

  async sendScheduleUpdated(adminFullName: string, monthLabel: string): Promise<void> {
    const message = `📅 Розклад на <b>${monthLabel}</b> оновлено адміністратором <b>${adminFullName}</b>`;
    await telegramService.sendToGroup(message);
  },

  async sendTestMessage(): Promise<void> {
    await telegramService.sendToGroup('✅ Тестове повідомлення від DutyShift Portal. Telegram інтеграція працює!');
  },

  getBotInfo() {
    return bot ? bot.telegram.getMe() : null;
  },

  isRunning(): boolean {
    return bot !== null;
  },
};
