import { z } from 'zod';
import { prisma } from '../../config/database.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(80).optional(),
  actorId: z.string().trim().max(40).optional(),
});

export const listAuditLogsController = asyncHandler(async (req, res) => {
  const query = querySchema.parse(req.query);
  const where = {
    ...(query.action ? { action: { contains: query.action, mode: 'insensitive' as const } } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
  };
  const [total, items] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { actor: { select: { id: true, email: true, displayName: true } } },
    }),
  ]);
  res.json({
    data: items,
    pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) },
  });
});
