import { Router, Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import rateLimit from 'express-rate-limit';
import { authService } from './auth.service';
import { authenticate, AuthRequest } from '../../middleware/auth.middleware';
import { config } from '../../config';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { success: false, message: 'Забагато спроб. Спробуйте через 15 хвилин.' },
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting for test requests (identified by header or env)
  skip: (req) => {
    const testKey = req.headers['x-test-bypass'];
    return testKey === process.env.TEST_BYPASS_KEY && !!process.env.TEST_BYPASS_KEY;
  },
});

const isHttps = config.appUrl.startsWith('https://');

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isHttps,
  // Use Lax for IP-based deployments (Strict causes issues with headless browsers on IP addresses)
  sameSite: 'lax' as const,
  path: '/',
};

router.post(
  '/login',
  authLimiter,
  [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty(),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }

    try {
      const { email, password } = req.body;
      const ip = req.ip || '';
      const tokens = await authService.login(email, password, ip);

      res.cookie('accessToken', tokens.accessToken, {
        ...COOKIE_OPTIONS,
        maxAge: 15 * 60 * 1000,
      });
      res.cookie('refreshToken', tokens.refreshToken, {
        ...COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      res.json({ success: true, data: { accessToken: tokens.accessToken } });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const refreshToken = req.cookies?.refreshToken;
  if (!refreshToken) {
    res.status(401).json({ success: false, message: 'Refresh token відсутній' });
    return;
  }

  try {
    const tokens = await authService.refresh(refreshToken, req.ip || '');
    res.cookie('accessToken', tokens.accessToken, {
      ...COOKIE_OPTIONS,
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('refreshToken', tokens.refreshToken, {
      ...COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({ success: true, data: { accessToken: tokens.accessToken } });
  } catch (err: unknown) {
    const error = err as Error & { status?: number };
    res.status(error.status || 401).json({ success: false, message: error.message });
  }
});

router.post('/logout', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  await authService.logout(req.user!.id, req.ip || '');
  res.clearCookie('accessToken');
  res.clearCookie('refreshToken');
  res.json({ success: true, message: 'Вихід виконано' });
});

router.post(
  '/register',
  [
    body('token').notEmpty(),
    body('firstName').matches(/^[А-ЯІЇЄҐа-яіїєґ'-]+$/).withMessage('Тільки кириличні символи'),
    body('lastName').matches(/^[А-ЯІЇЄҐа-яіїєґ'-]+$/).withMessage('Тільки кириличні символи'),
    body('position').notEmpty(),
    body('phone').matches(/^\+38\d{10}$/).withMessage('Формат: +38XXXXXXXXXX'),
    body('password')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&_#^()\-+=])[A-Za-z\d@$!%*?&_#^()\-+=]{8,}$/)
      .withMessage('Мінімум 8 символів: великі/малі літери, цифра, спецсимвол'),
    body('color').matches(/^#[0-9A-Fa-f]{6}$/),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }

    try {
      await authService.completeRegistration(req.body);
      res.json({ success: true, message: 'Реєстрацію завершено' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/forgot-password',
  authLimiter,
  [body('email').isEmail().normalizeEmail()],
  async (req: Request, res: Response): Promise<void> => {
    try {
      await authService.requestPasswordReset(req.body.email);
      res.json({ success: true, message: 'Якщо email існує, лист надіслано' });
    } catch {
      res.json({ success: true, message: 'Якщо email існує, лист надіслано' });
    }
  }
);

router.post(
  '/reset-password',
  [
    body('token').notEmpty(),
    body('password')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&_#^()\-+=])[A-Za-z\d@$!%*?&_#^()\-+=]{8,}$/)
      .withMessage('Мінімум 8 символів: великі/малі літери, цифра, спецсимвол'),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      await authService.resetPassword(req.body.token, req.body.password);
      res.json({ success: true, message: 'Пароль успішно змінено' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.get('/me', authenticate, async (req: AuthRequest, res: Response): Promise<void> => {
  const user = await import('../../config/prisma').then(({ prisma }) =>
    prisma.user.findUnique({ where: { id: req.user!.id } })
  );
  res.json({ success: true, data: user });
});

export { router as authRouter };
