import type { RequestHandler } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/database.ts';
import { ApiError } from '../utils/ApiError.ts';
import { verifyAccessToken } from '../services/token.service.ts';

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.get('authorization');
    const bearer = header?.match(/^Bearer\s+(.+)$/i)?.[1];
    const token = bearer || req.cookies?.mh_access;
    if (!token) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');

    const userId = await verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: { permissions: { include: { permission: { select: { key: true } } } } },
        },
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE || !user.emailVerifiedAt) {
      throw new ApiError(401, 'Your account is unavailable. Sign in again.', 'account_unavailable');
    }
    req.auth = {
      id: user.id,
      email: user.email,
      role: user.role.name,
      status: user.status,
      permissions: user.role.permissions.map(({ permission }) => permission.key),
    };
    next();
  } catch (error) {
    next(error);
  }
};

export const requirePermission = (permission: string): RequestHandler => (req, _res, next) => {
  if (!req.auth) {
    next(new ApiError(401, 'Sign in to continue.', 'authentication_required'));
    return;
  }
  if (!req.auth.permissions.includes('*') && !req.auth.permissions.includes(permission)) {
    next(new ApiError(403, 'You do not have permission to perform this action.', 'permission_denied'));
    return;
  }
  next();
};

export const requireRole = (...roles: string[]): RequestHandler => (req, _res, next) => {
  if (!req.auth) {
    next(new ApiError(401, 'Sign in to continue.', 'authentication_required'));
    return;
  }
  if (!roles.includes(req.auth.role)) {
    next(new ApiError(403, 'This action requires an elevated role.', 'role_required'));
    return;
  }
  next();
};
