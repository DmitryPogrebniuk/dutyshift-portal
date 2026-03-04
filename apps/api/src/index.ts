import 'dotenv/config';
import http from 'http';
import { app } from './app';
import { config } from './config';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { initTelegramBot } from './modules/notifications/telegram.service';
import { initScheduler } from './modules/admin/scheduler';

const server = http.createServer(app);

const start = async (): Promise<void> => {
  try {
    // Test DB connection
    await prisma.$connect();
    logger.info('✅ Database connected');

    // Start cron jobs
    initScheduler();

    // Start Telegram bot (always try — reads token from DB or env)
    await initTelegramBot();
    server.listen(config.port, '0.0.0.0', () => {
      logger.info(`✅ Server running on port ${config.port} [${config.nodeEnv}]`);
    });
  } catch (err) {
    logger.error('Failed to start server', { error: err });
    process.exit(1);
  }
};

process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
});

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

start();
