import { z } from 'zod';

export const roleIdSchema = z.object({ id: z.string().min(1).max(40) });
export const roleCreateSchema = z.object({
  name: z.string().trim().regex(/^[a-z][a-z0-9_]{1,39}$/),
  description: z.string().trim().max(500).optional(),
});
export const roleUpdateSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const rolePermissionSchema = z.object({
  permissions: z.array(z.string().trim().min(1).max(100)).max(100),
});
export const permissionCreateSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/).max(100),
  description: z.string().trim().max(500).optional(),
});
