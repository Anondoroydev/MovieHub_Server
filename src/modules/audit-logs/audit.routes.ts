import { Router } from 'express';
import { authenticate, requirePermission } from '../../middlewares/auth.middleware.ts';
import { listAuditLogsController } from './audit.controller.ts';

export const auditRouter = Router();
auditRouter.use(authenticate, requirePermission('audit_logs.read'));
auditRouter.get('/', listAuditLogsController);
