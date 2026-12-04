export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'MovieHub API',
    version: '1.0.0',
    description: 'Movie catalog, user, streaming, and administration API.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      refreshCookie: { type: 'apiKey', in: 'cookie', name: 'mh_refresh' },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} },
          },
        },
      },
    },
  },
  paths: {
    '/auth/register': {
      post: {
        summary: 'Register using email and password',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['email', 'password', 'displayName'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 12 }, displayName: { type: 'string' } } } } },
        },
        responses: { '201': { description: 'Verification email sent.' }, '400': { description: 'Invalid input.' } },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Sign in and receive an access token',
        responses: { '200': { description: 'Session created; refresh token is an HttpOnly cookie.' }, '401': { description: 'Invalid credentials.' } },
      },
    },
    '/movies': {
      get: {
        summary: 'Browse published movies without authentication',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', minimum: 1 } },
          { in: 'query', name: 'pageSize', schema: { type: 'integer', minimum: 1, maximum: 100 } },
          { in: 'query', name: 'search', schema: { type: 'string' } },
          { in: 'query', name: 'genre', schema: { type: 'string' } },
          { in: 'query', name: 'category', schema: { type: 'string' } },
          { in: 'query', name: 'year', schema: { type: 'integer' } },
          { in: 'query', name: 'sort', schema: { type: 'string', enum: ['latest', 'oldest', 'rating', 'popular', 'title'] } },
        ],
        responses: { '200': { description: 'Paged public movie catalog.' } },
      },
    },
    '/movies/{slug}': {
      get: {
        summary: 'Get published movie details',
        parameters: [{ in: 'path', name: 'slug', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Movie details with short-lived signed artwork URLs.' }, '404': { description: 'Movie not found.' } },
      },
    },
    '/stream/{id}': {
      get: {
        summary: 'Stream an authorized movie using an optional byte range',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }, { in: 'header', name: 'Range', schema: { type: 'string', example: 'bytes=0-1048575' } }],
        responses: { '200': { description: 'Full media response.' }, '206': { description: 'Partial media response.' }, '401': { description: 'Authentication required.' } },
      },
    },
    '/admin/movies': {
      get: {
        summary: 'List movies including drafts (requires movies.read)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Paged movie records.' }, '403': { description: 'Insufficient permission.' } },
      },
      post: {
        summary: 'Create a movie draft (requires movies.create)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Draft created.' }, '403': { description: 'Insufficient permission.' } },
      },
    },
    '/admin/dashboard': {
      get: {
        summary: 'Read platform statistics (requires dashboard.read)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Dashboard counts.' }, '403': { description: 'Insufficient permission.' } },
      },
    },
  },
};
