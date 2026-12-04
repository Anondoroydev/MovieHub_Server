import { prisma } from '../../config/database.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { writeAudit } from '../audit-logs/audit.service.ts';

const slugify = (value: string): string => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 100);
const normalizedSlug = (value: string): string => {
  const slug = slugify(value);
  if (!slug) throw new ApiError(400, 'Name must produce a valid URL slug.', 'invalid_slug');
  return slug;
};

type TaxonomyInput = { name?: string; slug?: string; sortOrder?: number; isActive?: boolean };

export const listGenres = () => prisma.genre.findMany({
  orderBy: { name: 'asc' },
  include: { _count: { select: { movies: true } } },
});
export const listCategories = (includeInactive = false) => prisma.category.findMany({
  where: includeInactive ? undefined : { isActive: true },
  orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  include: { _count: { select: { movies: true } } },
});

export const createGenre = async (actorId: string, input: TaxonomyInput) => {
  const genre = await prisma.genre.create({
    data: { name: input.name!, slug: normalizedSlug(input.slug ?? input.name!) },
  });
  await writeAudit({ actorId, action: 'admin.genre.create', entityType: 'genre', entityId: genre.id });
  return genre;
};
export const updateGenre = async (actorId: string, id: string, input: TaxonomyInput) => {
  const current = await prisma.genre.findUnique({ where: { id } });
  if (!current) throw new ApiError(404, 'Genre not found.', 'genre_not_found');
  const genre = await prisma.genre.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: normalizedSlug(input.slug) } : input.name !== undefined ? { slug: normalizedSlug(input.name) } : {}),
    },
  });
  await writeAudit({ actorId, action: 'admin.genre.update', entityType: 'genre', entityId: id });
  return genre;
};
export const deleteGenre = async (actorId: string, id: string) => {
  await prisma.$transaction(async (tx) => {
    const genre = await tx.genre.findUnique({ where: { id }, include: { _count: { select: { movies: true } } } });
    if (!genre) throw new ApiError(404, 'Genre not found.', 'genre_not_found');
    if (genre._count.movies > 0) throw new ApiError(409, 'Remove this genre from movies before deleting it.', 'genre_in_use');
    await tx.auditLog.create({ data: { actorId, action: 'admin.genre.delete', entityType: 'genre', entityId: id } });
    await tx.genre.delete({ where: { id } });
  });
};

export const createCategory = async (actorId: string, input: TaxonomyInput) => {
  const category = await prisma.category.create({
    data: {
      name: input.name!,
      slug: normalizedSlug(input.slug ?? input.name!),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
  });
  await writeAudit({ actorId, action: 'admin.category.create', entityType: 'category', entityId: category.id });
  return category;
};
export const updateCategory = async (actorId: string, id: string, input: TaxonomyInput) => {
  const current = await prisma.category.findUnique({ where: { id } });
  if (!current) throw new ApiError(404, 'Category not found.', 'category_not_found');
  const category = await prisma.category.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: normalizedSlug(input.slug) } : input.name !== undefined ? { slug: normalizedSlug(input.name) } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
  await writeAudit({ actorId, action: 'admin.category.update', entityType: 'category', entityId: id });
  return category;
};
export const deleteCategory = async (actorId: string, id: string) => {
  await prisma.$transaction(async (tx) => {
    const category = await tx.category.findUnique({ where: { id }, include: { _count: { select: { movies: true } } } });
    if (!category) throw new ApiError(404, 'Category not found.', 'category_not_found');
    if (category._count.movies > 0) throw new ApiError(409, 'Remove this category from movies before deleting it.', 'category_in_use');
    await tx.auditLog.create({ data: { actorId, action: 'admin.category.delete', entityType: 'category', entityId: id } });
    await tx.category.delete({ where: { id } });
  });
};
