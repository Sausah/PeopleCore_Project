# PeopleCore Deployment Guide

## 1. Prerequisites
- Docker Engine 24+ and Docker Compose v2
- Or for local non-container development: Node.js 20+, Python 3.11+, PostgreSQL 16 with `pgvector`, Redis 7.

## 2. Environment Configuration
1. Copy `.env.example` to `.env`.
2. Replace `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `INTERNAL_SERVICE_TOKEN`, and `POSTGRES_PASSWORD` with strong randomly generated secrets (`openssl rand -hex 32`).
3. In production, set `ENABLE_DEMO_SEED=false` and `NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS=false`.
4. To use a live OpenAI-compatible model, set `AI_PROVIDER=openai`, `OPENAI_BASE_URL`, and `OPENAI_API_KEY`. Keep `AI_PROVIDER=mock` for air-gapped or deterministic deployments.

## 3. Containerized Deployment (Docker Compose)
Each service runs in its own isolated container with a dedicated non-root user, health checks, and graceful `SIGTERM` handling:
```bash
docker compose up --build -d
```
Apply Prisma migrations on first deploy:
```bash
docker compose exec api npx prisma migrate deploy --schema=/app/prisma/schema.prisma
```

## 4. Service Ports & Health Checks
| Service | Port | Health Endpoint |
|---|---|---|
| `web` (Next.js) | `3000` | `GET /api/health` |
| `api` (Express) | `4000` | `GET /api/v1/health` & `/api/v1/ready` |
| `payroll` (FastAPI) | `8001` | `GET /health` |
| `analytics` (FastAPI) | `8002` | `GET /health` |
| `ai` (FastAPI) | `8003` | `GET /health` |
| `postgres` (pgvector) | `5432` | `pg_isready` |
| `redis` | `6379` | `redis-cli ping` |
