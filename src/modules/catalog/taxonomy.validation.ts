import { z } from 'zod';

export const genreCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(100).optional(),
});
export const genreUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(1).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(100).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100_000).optional(),
});
export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(1).max(100).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100_000).optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.');
export const taxonomyIdSchema = z.object({ id: z.string().min(1).max(40) });
