import { Router, Response } from 'express';
import { body, param, query, validationResult } from 'express-validator';
import { authenticate, requireRole, AuthRequest } from '../../middleware/auth.middleware';
import { scheduleService } from './schedule.service';
import { UserRole } from '@prisma/client';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const year = parseInt(req.query.year as string) || new Date().getFullYear();
    const month = parseInt(req.query.month as string) || new Date().getMonth() + 1;
    const data = await scheduleService.getMonth(year, month);
    res.json({ success: true, data });
  } catch (err: unknown) {
    const error = err as Error & { status?: number };
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

router.get('/current', async (_req, res: Response): Promise<void> => {
  const data = await scheduleService.getCurrentDuty();
  res.json({ success: true, data });
});

router.post(
  '/generate',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  [body('year').isInt({ min: 2024 }), body('month').isInt({ min: 1, max: 12 })],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      await scheduleService.generateRoundRobin(req.body.year, req.body.month, req.user!.id);
      res.json({ success: true, message: 'Розклад успішно згенеровано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/assign',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  [
    body('userId').isUUID(),
    body('date').isISO8601(),
    body('isPrimary').isBoolean(),
  ],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      const entry = await scheduleService.assign(
        req.body.userId,
        new Date(req.body.date),
        req.body.isPrimary,
        req.user!.id
      );
      res.json({ success: true, data: entry });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/swap',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  [body('date1').isISO8601(), body('date2').isISO8601()],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    try {
      await scheduleService.swap(new Date(req.body.date1), new Date(req.body.date2), req.user!.id);
      res.json({ success: true, message: 'Обмін виконано' });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

router.post('/:id/confirm', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entry = await scheduleService.confirm(req.params.id, req.user!.id);
    res.json({ success: true, data: entry });
  } catch (err: unknown) {
    const error = err as Error & { status?: number };
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

router.post('/:id/reject', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entry = await scheduleService.reject(req.params.id, req.user!.id);
    res.json({ success: true, data: entry });
  } catch (err: unknown) {
    const error = err as Error & { status?: number };
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

router.patch('/:id/notes', async (req: AuthRequest, res: Response): Promise<void> => {
  const entry = await scheduleService.addNote(req.params.id, req.body.notes, req.user!.id);
  res.json({ success: true, data: entry });
});

router.delete(
  '/:id',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      await scheduleService.remove(req.params.id, req.user!.id);
      res.json({ success: true });
    } catch (err: unknown) {
      const error = err as Error & { status?: number };
      res.status(error.status || 500).json({ success: false, message: error.message });
    }
  }
);

// Blocked dates
router.get('/blocked-dates', async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user!.role === UserRole.DUTY ? req.user!.id : undefined;
  const data = await scheduleService.getBlockedDates(userId);
  res.json({ success: true, data });
});

router.post(
  '/blocked-dates',
  [
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('reason').notEmpty(),
  ],
  async (req: AuthRequest, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ success: false, errors: errors.array() });
      return;
    }
    const data = await scheduleService.requestBlockedDate(
      req.user!.id,
      new Date(req.body.startDate),
      new Date(req.body.endDate),
      req.body.reason
    );
    res.json({ success: true, data });
  }
);

router.post(
  '/blocked-dates/:id/approve',
  requireRole(UserRole.ADMIN, UserRole.SUPERADMIN),
  async (req: AuthRequest, res: Response): Promise<void> => {
    const data = await scheduleService.approveBlockedDate(req.params.id, req.user!.id);
    res.json({ success: true, data });
  }
);

export { router as scheduleRouter };
