import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config/env.ts';
import { authRateLimiter } from '../../middlewares/rate-limit.middleware.ts';
import { authenticate } from '../../middlewares/auth.middleware.ts';
import {
  changePasswordSchema,
  emailSchema,
  googleCallbackSchema,
  googleCredentialSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from './auth.validation.ts';
import {
  changePassword,
  linkGoogleAccount,
  login,
  logout,
  refreshSession,
  register,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signInWithGoogle,
  stateMatches,
  verifyEmail,
} from './auth.service.ts';
import { createGoogleAuthUrl, exchangeGoogleCode } from '../../services/google.service.ts';
import { ApiError } from '../../utils/ApiError.ts';
import { asyncHandler } from '../../utils/asyncHandler.ts';

const accessCookie = 'mh_access';
const refreshCookie = 'mh_refresh';
const oauthStateCookie = 'mh_google_state';
const cookieSecure = env.COOKIE_SECURE || env.NODE_ENV === 'production';

const baseCookie = {
  httpOnly: true,
  secure: cookieSecure,
  sameSite: env.COOKIE_SAME_SITE,
} as const;

const setSessionCookies = (res: Response, session: { accessToken: string; refreshToken: string }): void => {
  res.cookie(accessCookie, session.accessToken, {
    ...baseCookie,
    path: '/api/v1',
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  res.cookie(refreshCookie, session.refreshToken, {
    ...baseCookie,
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
};

const clearSessionCookies = (res: Response): void => {
  res.clearCookie(accessCookie, { ...baseCookie, path: '/api/v1' });
  res.clearCookie(refreshCookie, { ...baseCookie, path: '/api/v1/auth' });
};

export const registerController = asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const user = await register(input);
  res.status(201).json({ data: user, message: 'Check your email to verify your MovieHub account.' });
});

export const loginController = asyncHandler(async (req, res) => {
  const session = await login(loginSchema.parse(req.body));
  setSessionCookies(res, session);
  res.json({ data: { user: session.user, accessToken: session.accessToken } });
});

export const refreshController = asyncHandler(async (req, res) => {
  const session = await refreshSession(req.cookies?.[refreshCookie]);
  setSessionCookies(res, session);
  res.json({ data: { user: session.user, accessToken: session.accessToken } });
});

export const logoutController = asyncHandler(async (req, res) => {
  await logout(req.cookies?.[refreshCookie]);
  clearSessionCookies(res);
  res.status(204).end();
});

export const verifyEmailController = asyncHandler(async (req, res) => {
  const parsed = tokenSchema.parse({ token: req.method === 'GET' ? req.query.token : req.body?.token });
  await verifyEmail(parsed.token);
  if (req.method === 'GET') {
    res.redirect(new URL('/?emailVerified=1', env.FRONTEND_URL).toString());
    return;
  }
  res.json({ message: 'Email verified. You can now sign in.' });
});

export const resendVerificationController = asyncHandler(async (req, res) => {
  const { email } = emailSchema.parse(req.body);
  await resendVerification(email);
  res.json({ message: 'If the account needs verification, an email has been sent.' });
});

export const forgotPasswordController = asyncHandler(async (req, res) => {
  const { email } = emailSchema.parse(req.body);
  await requestPasswordReset(email);
  res.json({ message: 'If an active account exists, password reset instructions have been sent.' });
});

export const resetPasswordController = asyncHandler(async (req, res) => {
  const { token, password } = resetPasswordSchema.parse(req.body);
  await resetPassword(token, password);
  res.json({ message: 'Password changed. Sign in with your new password.' });
});

export const changePasswordController = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  await changePassword(req.auth!.id, currentPassword, newPassword);
  clearSessionCookies(res);
  res.json({ message: 'Password changed. Sign in again on your devices.' });
});

export const startGoogleController = asyncHandler(async (_req, res) => {
  const state = randomBytes(32).toString('base64url');
  res.cookie(oauthStateCookie, state, {
    ...baseCookie,
    path: '/api/v1/auth/google/callback',
    maxAge: 10 * 60 * 1000,
  });
  res.json({ data: { authorizationUrl: createGoogleAuthUrl(state) } });
});

export const googleCallbackController = asyncHandler(async (req, res) => {
  if (req.query.error) throw new ApiError(401, 'Google sign-in was cancelled.', 'google_auth_cancelled');
  const { code, state } = googleCallbackSchema.parse(req.query);
  const expectedState = req.cookies?.[oauthStateCookie] as string | undefined;
  res.clearCookie(oauthStateCookie, { ...baseCookie, path: '/api/v1/auth/google/callback' });
  if (!stateMatches(expectedState, state)) {
    throw new ApiError(401, 'Google sign-in could not be verified.', 'oauth_state_invalid');
  }
  const session = await signInWithGoogle(await exchangeGoogleCode(code));
  setSessionCookies(res, session);
  const redirect = new URL('/', env.FRONTEND_URL);
  redirect.searchParams.set('oauth', 'complete');
  res.redirect(redirect.toString());
});

export const linkGoogleController = asyncHandler(async (req, res) => {
  const { idToken } = googleCredentialSchema.parse(req.body);
  await linkGoogleAccount(req.auth!.id, idToken);
  res.status(204).end();
});

export const authController = {
  register: registerController,
  login: loginController,
  refresh: refreshController,
  logout: logoutController,
  verifyEmail: verifyEmailController,
  resendVerification: resendVerificationController,
  forgotPassword: forgotPasswordController,
  resetPassword: resetPasswordController,
  changePassword: changePasswordController,
  startGoogle: startGoogleController,
  googleCallback: googleCallbackController,
  linkGoogle: linkGoogleController,
  authRateLimiter,
  authenticate,
};

export const requestUserId = (req: Request): string => {
  if (!req.auth) throw new ApiError(401, 'Sign in to continue.', 'authentication_required');
  return req.auth.id;
};
