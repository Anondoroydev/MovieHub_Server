import { z } from 'zod';

const movieFields = {
  title: z.string().trim().min(1).max(160),
  slug: z.string().trim().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().min(1).max(10_000),
  releaseYear: z.coerce.number().int().min(1888).max(new Date().getFullYear() + 10).nullable(),
  durationSec: z.coerce.number().int().positive().max(172_800).nullable(),
  language: z.string().trim().min(2).max(40),
  cast: z.array(z.string().trim().min(1).max(120)).max(100),
  director: z.string().trim().max(160).nullable(),
  rating: z.coerce.number().min(0).max(10),
  downloadable: z.boolean(),
  genreIds: z.array(z.string().min(1).max(40)).max(30),
  categoryIds: z.array(z.string().min(1).max(40)).max(30),
};

export const movieCreateSchema = z.object({
  ...movieFields,
  slug: movieFields.slug.optional(),
  releaseYear: movieFields.releaseYear.optional(),
  durationSec: movieFields.durationSec.optional(),
  cast: movieFields.cast.default([]),
  director: movieFields.director.optional(),
  rating: movieFields.rating.default(0),
  downloadable: movieFields.downloadable.default(false),
  genreIds: movieFields.genreIds.default([]),
  categoryIds: movieFields.categoryIds.default([]),
});

export const movieUpdateSchema = z.object({
  title: movieFields.title.optional(),
  slug: movieFields.slug.optional(),
  description: movieFields.description.optional(),
  releaseYear: movieFields.releaseYear.optional(),
  durationSec: movieFields.durationSec.optional(),
  language: movieFields.language.optional(),
  cast: movieFields.cast.optional(),
  director: movieFields.director.optional(),
  rating: movieFields.rating.optional(),
  downloadable: movieFields.downloadable.optional(),
  genreIds: movieFields.genreIds.optional(),
  categoryIds: movieFields.categoryIds.optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.');

export const movieListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(160).optional(),
  genre: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  year: z.coerce.number().int().min(1888).max(new Date().getFullYear() + 10).optional(),
  language: z.string().trim().max(40).optional(),
  sort: z.enum(['latest', 'oldest', 'rating', 'popular', 'title']).default('latest'),
  published: z.enum(['true', 'false']).optional(),
  featured: z.enum(['true', 'false']).optional(),
});

export const movieIdSchema = z.object({ id: z.string().min(1).max(40) });
export const movieSlugSchema = z.object({ slug: z.string().min(1).max(180) });
export const movieStateSchema = z.object({ enabled: z.boolean() });
