import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import path from 'path';

import { config } from './config';
import { authRouter } from './modules/auth/auth.router';
import { usersRouter } from './modules/users/users.router';
import { scheduleRouter } from './modules/schedule/schedule.router';
import { curriRouter } from './modules/curri/curri.router';
import { auditRouter } from './modules/audit/audit.router';
import { adminRouter } from './modules/admin/admin.router';
import { reportsRouter } from './modules/reports/reports.router';
import { healthRouter } from './modules/health/health.router';
import { errorHandler, notFound } from './middleware/error.middleware';

const app = express();

// Security headers — CSP and HSTS managed by Nginx; helmet handles other headers only
app.use(
  helmet({
    contentSecurityPolicy: false,
    hsts: false,
  })
);

app.use(
  cors({
    origin: [config.frontendUrl, config.appUrl],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.text({ type: ['text/xml', 'application/xml', '*/xml'], limit: '1mb' }));

if (config.nodeEnv !== 'test') {
  app.use(morgan('combined'));
}

// Trust proxy (behind Nginx)
app.set('trust proxy', 1);

// Routes
app.use('/api/v1/health', healthRouter);
app.use('/api/curri', curriRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/schedule', scheduleRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/reports', reportsRouter);

// REST API v1 — public duty endpoints
app.get('/api/v1/duty/current', async (_req, res) => {
  const { scheduleService } = await import('./modules/schedule/schedule.service');
  const data = await scheduleService.getCurrentDuty();
  res.json({ success: true, data });
});

app.get('/api/v1/duty/today', async (_req, res) => {
  const { scheduleService } = await import('./modules/schedule/schedule.service');
  const data = await scheduleService.getCurrentDuty();
  res.json({ success: true, data });
});

// 404
app.use(notFound);
// Error handler
app.use(errorHandler);

export { app };
