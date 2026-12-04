import { env } from '../config/env.ts';
import { ApiError } from '../utils/ApiError.ts';

const TMDB_API_ORIGIN = 'https://api.themoviedb.org/3';

export interface TmdbResult {
  status: number;
  body: unknown;
}

export const fetchTmdbResource = async (path: string, query: URLSearchParams): Promise<TmdbResult> => {
  if (!env.TMDB_READ_TOKEN && !env.TMDB_API_KEY) {
    throw new ApiError(503, 'TMDB catalog is not configured.', 'tmdb_not_configured');
  }

  const url = new URL(`${TMDB_API_ORIGIN}/${path}`);
  if (env.TMDB_API_KEY && !env.TMDB_READ_TOKEN) query.set('api_key', env.TMDB_API_KEY);
  url.search = query.toString();

  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(env.TMDB_READ_TOKEN ? { Authorization: `Bearer ${env.TMDB_READ_TOKEN}` } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new ApiError(504, 'TMDB request timed out.', 'tmdb_timeout');
    }
    throw new ApiError(502, 'TMDB catalog is unavailable.', 'tmdb_unavailable');
  }

  if (response.status === 401 || response.status === 403) {
    throw new ApiError(503, 'TMDB credentials were rejected.', 'tmdb_credentials_invalid');
  }
  if (response.status === 429) {
    throw new ApiError(503, 'TMDB request limit reached. Try again shortly.', 'tmdb_upstream_rate_limit');
  }
  if (response.status >= 500) {
    throw new ApiError(502, 'TMDB catalog is temporarily unavailable.', 'tmdb_upstream_error');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(502, 'TMDB returned an invalid response.', 'tmdb_invalid_response');
  }

  return { status: response.status, body };
};
