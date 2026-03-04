import { Router, Response } from 'express';
import { body, param, validationResult } from 'express-validator';
import { authenticate, requireRole, AuthRequest } from '../../middleware/auth.middleware';
import { usersService } from './users.service';
import { authService } from '../auth/auth.service';
import { UserRole } from '@prisma/client';

const router = Router();

router.use(authenticate);

router.get('/', async (_req: AuthRequest, res: Response): Promise<void> => {
  const users = await usersService.getAll();
  res.json({ success: true, data: users });
});

router.get('/all', requireRole(UserRole.ADMIN, UserRole.SUPERADMIN), async (_req, res: Response): Promise<void> => {
  const users = await usersService.getAll(true);
  res.json({ success: true, data: users });
});

router.get('/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = await usersService.getById(req.params.id);
    res.json({ success: true, data: user });
  } catch (err: unknown) {
    const error = err as Error & { status?: number };
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

router.patch(
  '/:id',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  [
    param('id').isUUID(),
    body('phone').optional().matches(/^\+38\d{10}$/),
    body('color').optional().matches(/^#[0-9A-Fa-f]{6}$/),
  ],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      const user = await usersService.update(req.params.id, req.body, req.user!.id);
      res.json({ success: true, data: user });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.patch(
  '/:id/availability',
  [param('id').isUUID(), body('status').isIn(['AVAILABLE', 'BUSY', 'TEMPORARILY_UNAVAILABLE'])],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    if (req.user!.id !== req.params.id && req.user!.role === UserRole.DUTY) {
      res.status(403).json({ success: false, message: 'Недостатньо прав' });
      return;
    }
    await usersService.updateAvailability(req.params.id, req.body.status);
    res.json({ success: true });
  }
);

router.post(
  '/:id/deactivate',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      await usersService.setActive(req.params.id, false, req.user!.id);
      res.json({ success: true, message: 'Акаунт деактивовано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/:id/activate',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      await usersService.setActive(req.params.id, true, req.user!.id);
      res.json({ success: true, message: 'Акаунт активовано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/:id/reset-password',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      await usersService.resetPassword(req.params.id, req.user!.id);
      res.json({ success: true, message: 'Лист зі скиданням пароля надіслано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/invite',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  [body('email').isEmail().normalizeEmail()],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      const { email, firstName, lastName, middleName, phone, position, role, color } = req.body;
      await authService.createInvitation(email, req.user!.id, {
        firstName, lastName, middleName, phone, position, role, color,
      });
      res.json({ success: true, message: 'Запрошення надіслано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.delete(
  '/:id',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      await usersService.setActive(req.params.id, false, req.user!.id);
      res.json({ success: true, message: 'Акаунт деактивовано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

export { router as usersRouter };
