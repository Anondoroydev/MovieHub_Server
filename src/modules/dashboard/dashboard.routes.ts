import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';
import { getDashboardStats } from './dashboard.service.ts';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate, requirePermission('dashboard.read'));
dashboardRouter.get('/', asyncHandler(async (_req, res) => {
  res.json({ data: await getDashboardStats() });
}));
