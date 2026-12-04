import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.ts';

export type AuditInput = {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonObject;
  ipHash?: string | null;
};

export const writeAudit = (input: AuditInput): Promise<unknown> =>
  prisma.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata,
      ipHash: input.ipHash ?? null,
    },
  });
