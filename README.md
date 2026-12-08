# Backend NestJS

Production-ready NestJS 11 template on Fastify: REST + GraphQL, JWT auth with Active Directory and 18 social providers, a real CQRS write path (MongoDB → PostgreSQL), Redis caching, transactional outbox, Kafka dead-letter queue, WebSocket push, and observability (Graylog, Prometheus, OpenTelemetry) out of the box.

A built-in bilingual wiki (English / Português) documents every feature with copy-paste examples. It is served by the API itself at [http://localhost:3000](http://localhost:3000) once the app is running.

## Features

- **API surfaces** — REST under `/api/v1`, GraphQL at `/graphql`, Socket.IO gateway, Swagger at `/swagger`
- **Authentication** — JWT access/refresh tokens with roles and revocation, Argon2id passwords, on-prem Active Directory (LDAP/LDAPS), social login via a one-time code exchange: Google, Facebook, X/Twitter (PKCE), GitHub, Figma, LinkedIn, Slack, Atlassian, GitLab, Bitbucket, Discord, Twitch, Amazon, Patreon, Dropbox, Steam (OpenID 2.0), Apple (OIDC form_post) and MetaMask (SIWE / EIP-4361)
- **CQRS & async writes** — commands write to MongoDB, events project into PostgreSQL, queries read PostgreSQL; write endpoints return `202 Accepted` with an `operationId` you can poll or receive over WebSocket
- **Caching** — Redis `CacheService`, stale-while-revalidate reads, `@EnableCache` repository decorator, cache warmers
- **Reliable messaging** — transactional outbox, Redis Pub/Sub fan-out to every instance, Kafka DLQ with exponential backoff
- **Resilience** — bulkhead, circuit breaker (opossum), Redis-backed rate limiting, feature flags, IP blocking of route probing
- **Observability** — health/liveness/readiness probes, Prometheus metrics at `/metrics`, OpenTelemetry tracing, correlation IDs, GELF logs to Graylog with secret redaction, audit trail
- **More modules** — email (SMTP/MailHog), WhatsApp (Evolution API), file storage (MinIO/S3), CPF/CNPJ validators
- **Quality gate** — 2500+ Jest unit tests plus e2e tests; a Husky pre-commit hook enforces coverage

## Stack

| Area | Technology |
|------|------------|
| Framework | NestJS 11, TypeScript, Fastify, `@nestjs/cqrs` |
| Write model | MongoDB 7 (Mongoose) |
| Read model | PostgreSQL 16 (TypeORM, migrations) |
| Cache, Pub/Sub, rate limits | Redis 7 (ioredis) |
| Dead-letter queue | Apache Kafka 3.9 (KRaft, kafkajs) |
| Storage | MinIO (S3-compatible) |
| Logs / metrics / traces | Graylog + OpenSearch, Prometheus, OpenTelemetry (OTLP) |
| Runtime | Node.js 24 (Docker image) |

## How a write works

```text
POST /api/v1/users ──► CommandBus ──► MongoDB insert ──► 202 { operationId, status: "pending" }
                                          │
                                   UserCreatedEvent
                                          ▼
                    PostgreSQL upsert · cache invalidation · outbox row
                          │ (failure → Kafka DLQ retries)    │
                          ▼                                  ▼
          GET /api/v1/operations/:id = completed    Redis Pub/Sub → WebSocket "user.created"
```

Reads go through the `QueryBus` to PostgreSQL behind a stale-while-revalidate cache. The `users` module is the reference implementation; the wiki's **Platform → CQRS & async writes** page has a step-by-step recipe for new modules.

## Quickstart (Docker)

Requirements: Docker Engine with Compose v2.

`.env.docker` must define every secret before Compose will start: `POSTGRES_PASSWORD`, `MONGO_ROOT_USERNAME` / `MONGO_ROOT_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY`, `KAFKA_UI_USERNAME` / `KAFKA_UI_PASSWORD`, `GRAYLOG_PASSWORD_SECRET` and `GRAYLOG_ROOT_PASSWORD_SHA2`. There are no default passwords; a missing one stops `docker compose` with an error naming it. Generate values with `openssl rand -base64 24`.

```bash
docker compose --env-file .env.docker up -d --build   # API + MongoDB + PostgreSQL + Redis + Kafka + MinIO + MailHog + Graylog
docker compose --env-file .env.docker ps               # status
docker compose --env-file .env.docker logs -f api      # API logs
curl http://localhost:3000/health                      # {"status":"ok"}
```

The image is multi-stage (deps → build → runner) and has a `HEALTHCHECK` on `/health`. Outside development `/health` returns only the status; set `HEALTH_DETAILED=true` to include pool details. Migrations run on boot.

Things to know about the Compose setup:

- **It runs with `NODE_ENV=production`.** Swagger is therefore off; add `SWAGGER_ENABLED=true` to `.env.docker` to enable it.
- **Only the API is reachable from other machines.** Infrastructure ports (5432, 6379, 27017, 9000/9001, 8025/1025, 8088, 9009, 12201) are bound to `127.0.0.1`. Stop anything else using them first, or change `POSTGRES_PORT`, `MONGO_PORT`, `REDIS_PORT`.
- **MongoDB requires authentication.** The API and Graylog connect as the root user from `MONGO_ROOT_USERNAME` / `MONGO_ROOT_PASSWORD` (`authSource=admin`). A Mongo volume created before this change has no root user: recreate it with `docker compose --env-file .env.docker down -v` (this erases local data in every volume) or create the user by hand.
- **Probing unknown routes gets an IP blocked.** In production/staging, `SECURITY_BLOCK_THRESHOLD` (20) requests to routes that do not exist within `SECURITY_BLOCK_WINDOW_MINUTES` (10) block the client IP for `SECURITY_BLOCK_TTL_MINUTES` (60). Loopback and private ranges are never blocked (`SECURITY_IP_ALLOWLIST`). To unblock by hand: `docker exec nestjs-backend-postgres psql -U postgres -d backend -c "DELETE FROM blocked_ips;"`
- **Behind a proxy or load balancer, set `TRUSTED_PROXIES`** (hop count or comma-separated IPs/CIDRs), or every client shares the proxy's IP for rate limiting and blocking. `X-Forwarded-For` is ignored without it. Cloudflare's `CF-Connecting-IP` is used only with `TRUST_CLOUDFLARE=true` and a connection from a Cloudflare range.
- **Graylog needs an input once.** Sign in as `admin` with the password whose SHA-256 is in `GRAYLOG_ROOT_PASSWORD_SHA2` (`echo -n 'your-password' | shasum -a 256`), go to *System → Inputs*, and launch a **GELF HTTP** input on port `12201`. Until then Graylog drops the API's logs.
- **Kafka UI asks for a login** (`KAFKA_UI_USERNAME` / `KAFKA_UI_PASSWORD`).
- **If Postgres says `database "backend" does not exist`,** a volume from an older run is being reused. Create the database with `docker exec nestjs-backend-postgres psql -U postgres -c "CREATE DATABASE backend;"`, or remove the volume.

### URLs

| Service | URL |
|---------|-----|
| Wiki | http://localhost:3000 |
| REST API | http://localhost:3000/api/v1 |
| GraphQL | http://localhost:3000/graphql |
| Swagger | http://localhost:3000/swagger (see note above) |
| Health | http://localhost:3000/health · `/api/v1/health/live` · `/api/v1/health/ready` |
| Prometheus metrics | http://localhost:3000/metrics |
| Kafka UI | http://localhost:8088 |
| MailHog | http://localhost:8025 |
| MinIO console | http://localhost:9001 |
| Graylog | http://localhost:9009 |

## Local development

1. `npm install`
2. `cp .env.example .env` and adjust hosts, credentials and any providers you enable.
3. Start the infrastructure: your own services, or Compose for infra only:
   ```bash
   docker compose --env-file .env.docker up -d postgres mongo redis minio mailhog
   ```
   Make sure the database named in `POSTGRES_DB` exists. Kafka is only reachable inside the Compose network (`kafka:9092`), so run a local broker if you need the DLQ. Without one, the API still starts but logs `DLQ is inactive`.
4. `npm run start:dev`. The API listens on http://localhost:3000.

## Configuration

All settings come from environment variables, loaded through `src/config/*.config.ts`. The wiki page **Backend Guide → Environment variables** (`/backend/environment`) lists every variable with its default.

In every environment other than `development` and `test` (so staging too), the API refuses to start without:

- `JWT_SECRET` and `JWT_REFRESH_SECRET`
- `SESSION_SECRET` — at least 32 characters (enforced in every environment)

Session cookies are `Secure` and Swagger is off there unless `SWAGGER_ENABLED=true`.

## Authentication at a glance

- Access tokens last `JWT_EXPIRATION_TIME` (1h) and refresh tokens `JWT_REFRESH_EXPIRATION_TIME` (7d). Both are HS256 with `iss`/`aud` checks; a session can be refreshed for at most `JWT_SESSION_MAX_AGE` (30d). Reusing a refresh token that was already rotated revokes the whole session.
- `POST /api/v1/auth/logout` revokes the current tokens (`{ refreshToken?, allDevices? }`). Changing or resetting a password revokes every older token and disconnects WebSockets; `POST /auth/change-password` returns a new token pair.
- `POST /api/v1/auth/verify-email` takes `{ token }` in the body (the old `GET ?token=` was removed). Registration always answers with the same message, whether or not the email is already registered.
- Passwords: 8–128 characters, upper/lower case, a digit and a symbol, and not in the common-password list. Ten failed logins on an account lock it for 15 minutes.
- Social logins need cookies (the OAuth `state` is bound to an HttpOnly cookie). A provider is linked to an existing account only when both the provider and the local account have a verified email; otherwise the API answers `409`.
- Redis is required for token revocation: if it is down, authenticated requests get `503` instead of skipping the check.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run start:dev` | Watch mode |
| `npm run build` / `npm run start:prod` | Compile to `dist/` and run it |
| `npm test` / `npm run test:watch` | Unit tests |
| `npm run test:cov` | Unit tests with coverage thresholds |
| `npm run test:e2e` | End-to-end tests (`test/`) |
| `npm run lint` / `npm run prettier` | ESLint (with `--fix`) / Prettier |
| `npm run migration:generate` | Generate a migration from entity changes (rename the generated `MigrationName`) |
| `npm run migration:run` / `migration:revert` / `migration:show` | Apply, roll back or list migrations |

## Project structure

```text
src/
├── main.ts              # bootstrap: Fastify, global prefix, sessions, Swagger, CORS
├── telemetry.ts         # OpenTelemetry (must stay the first import of main.ts)
├── app.module.ts        # module wiring, global guards
├── config/              # registerAs() config namespaces, one per area
├── common/              # platform services: cache, cqrs, outbox, pubsub, dlq, bulkhead,
│                        # circuit-breaker, feature-flags, metrics, graylog, security, audit, …
├── modules/             # features: auth, users, email, whatsapp, health, websocket-example
├── database/            # TypeORM data source and migrations
└── wiki/                # built-in documentation (Pug views + en-US / pt-BR locales)
test/                    # e2e suites
```

## Tests and coverage

The global thresholds (in `jest.config.js`) are **97% branches and functions, and 80% lines and statements**. The Husky pre-commit hook runs `npm run test:cov` and rejects the commit if a test fails or coverage drops below them. More in the wiki at `/tests`.

## Documentation

With the API running, open http://localhost:3000. Main sections:

- **Architecture** — request pipeline, persistence, cache, how the pieces relate
- **Backend Guide** — installation, PostgreSQL migrations, environment variables
- **Platform** — CQRS & async writes, caching, outbox/Pub/Sub/DLQ, resilience & flags, observability, file storage, validation & crypto
- **Authentication** — JWT, Active Directory (LDAP/LDAPS) and one page per social provider
- **Modules** — users, email, WhatsApp, security, audit logging, WebSocket (with a browser playground)

## Security

Report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md). Do not open public issues for them.

## Contributing

1. Fork the repository and create a branch from `main` (`git checkout -b feature/my-change`).
2. `npm install` and create `.env` from `.env.example`.
3. Follow the existing patterns: feature modules, DTOs with class-validator, Mongo/Postgres repositories, and commands/events for writes.
4. Add or update unit tests (`*.spec.ts`), and document new behavior in the wiki (both locales).
5. Make sure `npm run test:cov` passes. The pre-commit hook enforces it.
6. Open a pull request describing the problem, the solution and how to test it.

By contributing, you agree that your code is distributed under [GPL-3.0](./LICENSE).

## License

[GNU General Public License v3.0](./LICENSE) (GPL-3.0).
