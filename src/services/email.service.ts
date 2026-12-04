import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';
import { ApiError } from '../utils/ApiError.ts';

let transporter: Transporter | undefined;

export const ensureEmailDeliveryConfigured = (): void => {
  if (!env.SMTP_HOST || !env.EMAIL_FROM) {
    throw new ApiError(503, 'Email delivery is not configured.', 'email_unavailable');
  }
};

const getTransporter = (): Transporter => {
  ensureEmailDeliveryConfigured();
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER && env.SMTP_PASSWORD
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
      : {}),
  });
  return transporter;
};

const escapeHtml = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const send = async (to: string, subject: string, text: string, html: string): Promise<void> => {
  await getTransporter().sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
};

export const sendVerificationEmail = async (to: string, name: string, token: string): Promise<void> => {
  const link = new URL('/api/v1/auth/verify-email', env.PUBLIC_API_URL);
  link.searchParams.set('token', token);
  await send(
    to,
    'Verify your MovieHub account',
    `Hi ${name}, verify your account: ${link.toString()}`,
    `<p>Hi ${escapeHtml(name)},</p><p><a href="${escapeHtml(link.toString())}">Verify your MovieHub account</a></p>`,
  );
};

export const sendPasswordResetEmail = async (to: string, name: string, token: string): Promise<void> => {
  const link = new URL('/reset-password', env.FRONTEND_URL);
  link.searchParams.set('token', token);
  await send(
    to,
    'Reset your MovieHub password',
    `Hi ${name}, reset your password: ${link.toString()}`,
    `<p>Hi ${escapeHtml(name)},</p><p><a href="${escapeHtml(link.toString())}">Reset your MovieHub password</a></p>`,
  );
};
