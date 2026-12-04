# MovieHub Backend API

TypeScript REST API for MovieHub, built with Express, PostgreSQL, Prisma, JWT, and private S3-compatible media storage. Public catalog browsing does not require an account. Stream and download endpoints require an active authenticated user. Admin access is determined by database roles and permissions.

## Requirements

- Node.js 22.18+ and npm
- PostgreSQL 15+
- S3-compatible storage (AWS S3 or MinIO)
- SMTP for registration verification and password recovery

Google OAuth is optional and requires credentials from a configured Google OAuth client. Only upload video that MovieHub owns or is licensed to distribute.

## Local development

1. Copy `.env.example` to `.env`. Set separate random 32+ character `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values. Configure `DATABASE_URL`, and set the bootstrap account variables only when creating the first Super Admin. On Linux, `pnpm dev` also reads the private optional file `~/.config/moviehub/server.env` after `.env`; keep secrets there if the project filesystem cannot enforce private file permissions.
2. Install dependencies and start local support services:

   ```sh
   npm ci
   docker compose up -d postgres minio create-media-bucket mailpit
   ```

3. Apply the schema and seed built-in roles and permissions:

   ```sh
   npm run prisma:deploy
   npm run prisma:seed
   ```

   For local API execution outside Compose, `.env` should use the host ports: `DATABASE_URL=postgresql://moviehub:moviehub-local-only@localhost:5432/moviehub?schema=public`, MinIO `http://localhost:9000`, and Mailpit SMTP `localhost:1025`.

4. Start and verify the API:

   ```sh
   npm run dev
   curl http://localhost:5000/health/live
   ```

   The Swagger UI is available at `http://localhost:5000/docs`; its OpenAPI JSON is at `/docs/openapi.json`. The human-readable spec is in `docs/swagger.yaml`.

   The frontend's metadata catalog uses the optional read-only `/api/tmdb` proxy. Configure `TMDB_READ_TOKEN` (preferred) or `TMDB_API_KEY` in `.env` or the private local config file. The proxy only allows catalog GET endpoints and never provides video streaming; TMDB metadata does not grant rights to distribute media.

To run the entire stack in Docker, configure `.env` (including JWT secrets) and run `docker compose up --build`. Compose applies migrations before starting the API and uses local-only database, MinIO, and SMTP credentials; do not reuse them outside development. Set the bootstrap account variables before running the API, then create the initial roles/admin with `docker compose exec api npm run prisma:seed:compiled`.

## First Super Admin

Set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in the private `.env`, then run `npm run prisma:seed`. The seed hashes the password and creates the account only if that email is unused. It refuses to elevate an existing non-Super-Admin account. Remove those bootstrap values after the account is created. Never commit `.env` or use development credentials in production.

## Database and production

`prisma/schema.prisma` and `prisma/migrations/` define the relational schema. Use `npm run prisma:migrate` to create a migration during development and `npm run prisma:deploy` to apply committed migrations in production. Configure a private S3 bucket with least-privilege credentials, TLS, backups, SMTP, exact CORS origins, and secure cookies before production deployment. Media objects are private; artwork URLs are short-lived signed URLs and playback is proxied with HTTP Range support.

## Validation commands

```sh
npm run typecheck
npm run typecheck:test
npm run lint
npm test
npm run build
```

Database integration tests require a separately configured test PostgreSQL and are run with `npm run test:integration`.
Set `RUN_INTEGRATION_TESTS=true` and `TEST_DATABASE_URL` to enable the database-backed cases; they create and remove uniquely named test records.

## API routes

All application endpoints use `/api/v1`.

| Route | Access | Purpose |
| --- | --- | --- |
| `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Public/session | Email/password authentication and rotating refresh cookies |
| `/auth/verify-email`, `/auth/password/*`, `/auth/google*` | Public/session | Verification, reset, and Google OAuth |
| `/users/me` | User | Profile and account information |
| `/movies`, `/movies/latest`, `/movies/popular`, `/movies/featured`, `/movies/:slug` | Public | Published catalog, filtering, and details |
| `/genres`, `/categories` | Public read; permissioned writes | Taxonomy |
| `/stream/:id`, `/downloads/:id` | Active user | Authenticated Range streaming and permitted downloads |
| `/favorites`, `/watch-history` | Active user | Personal library and playback progress |
| `/admin/dashboard` | `dashboard.read` | Platform statistics |
| `/admin/users` | User-management permissions | Search, view, create, block, role changes, deletion |
| `/admin/movies` | Movie permissions | Draft CRUD, media uploads, publishing, featuring |
| `/admin/roles`, `/admin/permissions` | RBAC permissions | Role and permission management |
| `/admin/logs` | `audit_logs.read` | Paginated audit log |

Admin movie media routes include `POST /admin/movies/:id/media/:kind` (`poster`, `thumbnail`, `trailer`, or `video`) and subtitle upload/delete routes at `/admin/movies/:id/subtitles`.

Errors use `{ "error": { "code": "...", "message": "...", "details": ... } }`. Pagination returns `data` and `pagination` fields. Admin role permissions and user status are checked against PostgreSQL on each authenticated request; blocking a user revokes refresh tokens.
