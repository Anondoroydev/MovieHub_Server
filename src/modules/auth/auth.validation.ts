import { z } from 'zod';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12).max(128);

export const registerSchema = z.object({
  email,
  password: password.regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
  displayName: z.string().trim().min(2).max(80),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const emailSchema = z.object({ email });
export const tokenSchema = z.object({ token: z.string().min(32).max(256) });
export const resetPasswordSchema = tokenSchema.extend({
  password: password.regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password.regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
});
export const googleCredentialSchema = z.object({ idToken: z.string().min(20).max(8192) });
export const googleCallbackSchema = z.object({
  code: z.string().min(1).max(4096),
  state: z.string().min(20).max(512),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
