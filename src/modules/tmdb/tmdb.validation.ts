import type { Request } from 'express';
import { ApiError } from '../../utils/ApiError.ts';

const movieOrTvItemPath = '(?:movie|tv)/[1-9]\\d{0,8}(?:/(?:videos|external_ids|credits|reviews|similar|images|recommendations|season/[1-9]\\d{0,3}(?:/episode/[1-9]\\d{0,3})?))?';
const allowedPath = new RegExp(
  `^(?:trending/(?:all|movie|tv)/(?:day|week)|search/(?:multi|movie|tv)|discover/(?:movie|tv)|genre/(?:movie|tv)/list|movie/(?:popular|top_rated|upcoming|now_playing|latest)|${movieOrTvItemPath})$`,
);

const allowedQueryParameters = new Set([
  'page',
  'query',
  'language',
  'region',
  'with_genres',
  'without_genres',
  'sort_by',
  'primary_release_date.gte',
  'primary_release_date.lte',
  'first_air_date.gte',
  'first_air_date.lte',
  'vote_count.gte',
  'vote_average.gte',
  'with_original_language',
  'with_origin_country',
  'append_to_response',
  'include_image_language',
  'include_adult',
  'year',
  'timezone',
  'include_null_first_air_dates',
  'watch_region',
  'with_watch_providers',
  'with_runtime.gte',
  'with_runtime.lte',
  'with_keywords',
  'keywords',
  'certification_country',
  'certification',
  'certification.gte',
  'certification.lte',
  'with_release_type',
  'first_air_date_year',
  'primary_release_year',
  'external_source',
  'video',
  'with_companies',
  'with_networks',
]);

const allowedAppendFields = new Set([
  'credits',
  'external_ids',
  'images',
  'keywords',
  'recommendations',
  'release_dates',
  'reviews',
  'similar',
  'videos',
]);

export const isAllowedTmdbPath = (path: string): boolean => allowedPath.test(path);

export const serializeTmdbQuery = (query: Request['query']): URLSearchParams => {
  const params = new URLSearchParams();

  for (const [name, value] of Object.entries(query)) {
    if (!allowedQueryParameters.has(name) || typeof value !== 'string') {
      throw new ApiError(400, 'Unsupported TMDB query parameter.', 'invalid_tmdb_query');
    }

    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 500) {
      throw new ApiError(400, 'Invalid TMDB query parameter value.', 'invalid_tmdb_query');
    }
    if (name === 'page' && (!/^\d+$/.test(trimmed) || Number(trimmed) < 1 || Number(trimmed) > 500)) {
      throw new ApiError(400, 'TMDB page must be between 1 and 500.', 'invalid_tmdb_query');
    }
    if (name === 'append_to_response' && !trimmed.split(',').every((field) => allowedAppendFields.has(field))) {
      throw new ApiError(400, 'Unsupported TMDB append_to_response field.', 'invalid_tmdb_query');
    }
    if (['include_adult', 'include_null_first_air_dates', 'video'].includes(name) && !['true', 'false'].includes(trimmed)) {
      throw new ApiError(400, 'TMDB boolean query values must be true or false.', 'invalid_tmdb_query');
    }

    params.set(name, trimmed);
  }

  return params;
};
