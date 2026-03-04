import * as dotenv from 'dotenv';
dotenv.config();

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000'),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',

  db: {
    url: process.env.DATABASE_URL || '',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_me',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_me',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  smtp: {
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'DutyShift <noreply@dutyshift.local>',
  },

  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    groupChatId: process.env.TELEGRAM_GROUP_CHAT_ID || '',
  },

  cucm: {
    apiKey: process.env.CUCM_API_KEY || '',
    allowedIps: (process.env.CUCM_ALLOWED_IPS || '').split(',').filter(Boolean),
    fallbackNumber: process.env.CUCM_FALLBACK_NUMBER || '',
  },

  escalation: {
    telegramDelayMinutes: parseInt(process.env.ESCALATION_TELEGRAM_DELAY || '3'),
    backupDelayMinutes: parseInt(process.env.ESCALATION_BACKUP_DELAY || '5'),
    adminDelayMinutes: parseInt(process.env.ESCALATION_ADMIN_DELAY || '10'),
  },

  audit: {
    retentionDays: parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || '90'),
  },
};
