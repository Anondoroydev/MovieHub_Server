import type { UserStatus } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        id: string;
        email: string;
        role: string;
        status: UserStatus;
        permissions: string[];
      };
    }
  }
}

export {};
