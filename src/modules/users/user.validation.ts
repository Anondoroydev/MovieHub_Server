import { UserStatus } from '@prisma/client';
import { z } from 'zod';

const pageParams = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const userListSchema = pageParams.extend({
  search: z.string().trim().max(120).optional(),
  status: z.nativeEnum(UserStatus).optional(),
  role: z.string().trim().min(1).max(80).optional(),
});

export const userIdSchema = z.object({ id: z.string().min(1).max(40) });

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one profile field is required.');

export const adminCreateUserSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  displayName: z.string().trim().min(2).max(80),
  role: z.string().trim().min(1).max(80).default('user'),
});

export const userStatusSchema = z.object({
  blocked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const userRoleSchema = z.object({
  role: z.string().trim().min(1).max(80),
});
