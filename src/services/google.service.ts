import { OAuth2Client } from 'google-auth-library';
import { env, requireGoogleConfig } from '../config/env.ts';
import { ApiError } from '../utils/ApiError.ts';

export type GoogleIdentity = {
  providerAccountId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
};

const createClient = (): OAuth2Client => {
  const config = requireGoogleConfig();
  return new OAuth2Client(config.clientId, config.clientSecret, config.callbackUrl);
};

export const createGoogleAuthUrl = (state: string): string => {
  const client = createClient();
  return client.generateAuthUrl({
    access_type: 'online',
    prompt: 'select_account',
    scope: ['openid', 'email', 'profile'],
    state,
  });
};

const identityFromIdToken = async (idToken: string): Promise<GoogleIdentity> => {
  const config = requireGoogleConfig();
  const ticket = await createClient().verifyIdToken({ idToken, audience: config.clientId });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new ApiError(401, 'Google did not provide a verified account.', 'google_identity_invalid');
  }
  return {
    providerAccountId: payload.sub,
    email: payload.email.toLowerCase(),
    displayName: payload.name?.trim() || payload.email,
    avatarUrl: payload.picture || null,
  };
};

export const exchangeGoogleCode = async (code: string): Promise<GoogleIdentity> => {
  try {
    const client = createClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new ApiError(401, 'Google did not return an ID token.', 'google_identity_invalid');
    return await identityFromIdToken(tokens.id_token);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, 'Google sign-in could not be verified.', 'google_auth_failed');
  }
};

export const verifyGoogleCredential = async (idToken: string): Promise<GoogleIdentity> => {
  try {
    return await identityFromIdToken(idToken);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, 'Google sign-in could not be verified.', 'google_auth_failed');
  }
};

export const googleOAuthConfigured = (): boolean =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_CALLBACK_URL);
