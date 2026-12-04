import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.ts';
import { authRateLimiter } from '../../middlewares/rate-limit.middleware.ts';
import {
  changePasswordController,
  forgotPasswordController,
  googleCallbackController,
  linkGoogleController,
  loginController,
  logoutController,
  refreshController,
  registerController,
  resendVerificationController,
  resetPasswordController,
  startGoogleController,
  verifyEmailController,
} from './auth.controller.ts';

export const authRouter = Router();

authRouter.post('/register', authRateLimiter, registerController);
authRouter.post('/login', authRateLimiter, loginController);
authRouter.post('/refresh', authRateLimiter, refreshController);
authRouter.post('/logout', logoutController);
authRouter.get('/verify-email', verifyEmailController);
authRouter.post('/verify-email', verifyEmailController);
authRouter.post('/verify-email/resend', authRateLimiter, resendVerificationController);
authRouter.post('/password/forgot', authRateLimiter, forgotPasswordController);
authRouter.post('/password/reset', authRateLimiter, resetPasswordController);
authRouter.post('/password/change', authenticate, changePasswordController);
authRouter.get('/google', authRateLimiter, startGoogleController);
authRouter.get('/google/callback', authRateLimiter, googleCallbackController);
authRouter.post('/google/link', authenticate, linkGoogleController);
