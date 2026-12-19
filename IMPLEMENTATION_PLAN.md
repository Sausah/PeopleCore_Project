# PeopleCore Implementation Plan

## Phase 0 — Environment, Architecture, Documentation & Traceability (Current)
- Inspect local tooling (Node.js 22, npm 11, Python 3.13, uv, Docker, Git).
- Establish monorepo layout (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`, `services/payroll`, `services/analytics`, `services/ai`, `prisma`, `docs`).
- Create safe `.env.example` templates for root and every service.
- Publish initial documentation suite (Architecture, ERD, API, Deployment, Demo, Testing, Security Threat Model, Incident Response) with Mermaid diagrams.
- Establish `REQUIREMENTS_TRACEABILITY.md` mapping all 15 assessments and AI extensions.

## Phase 1 — Infrastructure, Database Schema & Seeding
- Author `packages/shared` (strict TS types, role/permission matrix, Zod validation schemas).
- Author `prisma/schema.prisma` covering all HRMS entities, refresh token families, payroll idempotency constraints, audit logs, and pgvector document embeddings.
- Create SQL migrations (including `CREATE EXTENSION IF NOT EXISTS vector`).
- Create idempotent, dev-only `prisma/seed.ts` seeding all 5 RBAC roles, departments, shifts, employees, leave balances, salary components, sample attendance/leave/reviews, and policy documents.
- Create non-root Dockerfiles for all 6 services and root `docker-compose.yml` with healthchecks and readiness dependencies.

## Phase 2 — Core Express API, Auth, RBAC & Audit
- Configure `apps/api` with Express, TypeScript strict mode, structured JSON logging, Helmet, CORS, rate-limiting, global error handler, and `/health` + `/ready` probes.
- Implement JWT access tokens + rotating refresh tokens (hashed in DB, family-level revocation on reuse detection) + `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`.
- Implement RBAC middleware and resource-level authorization helpers.
- Implement `/audit-logs` and `/settings` (RBAC permissions matrix & system configuration).

## Phase 3 — Core HRMS Domain APIs
- Implement CRUD + business invariants for:
  - Employees & Profiles (`/employees`)
  - Departments & Org Chart (`/departments`, `/org-chart`)
  - Onboarding & Offboarding (`/workflows/onboarding`, `/workflows/offboarding`)
  - Shifts & Attendance (`/shifts`, `/attendance`, including overnight shift calculation)
  - Leave Types, Balances & Requests (`/leaves`, transactional balance deduction + overlap rejection)
  - Salary Components (`/compensation`)
  - Performance Reviews (`/reviews`)
  - Employee Documents (`/documents`)

## Phase 4 — Python Payroll, Analytics & BullMQ Workers
- Build `services/payroll` (FastAPI + Pydantic + `Decimal` engine, configurable rounding, overtime, unpaid leave, unit & HTTPX tests).
- Integrate transactional, idempotent Payroll Runs & Payslips in `apps/api` (`POST /payroll/runs`, `POST /payroll/runs/:id/approve`, `POST /payroll/runs/:id/export-mock`) with human approval gate before finalizing.
- Build `services/analytics` (FastAPI + Pydantic + SQLAlchemy/psycopg) for workforce KPIs.
- Build `apps/worker` (BullMQ + Redis) for async payslip generation, mock export generation, and document embedding jobs with retries and graceful shutdown.

## Phase 5 — AI Service (LangGraph, RAG & MCP Tools)
- Build `services/ai` (FastAPI + LangGraph + OpenAI-compatible interface + deterministic mock provider).
- Implement pgvector role-aware & tenant-aware RAG retrieval with prompt-injection guards.
- Implement versioned prompts, bounded LangGraph workflows (typed state, checkpoints, retries, human approval gate, idempotency), and permission-checked MCP-compatible tools.
- Proxy SSE streaming, conversation history, cancellation, feedback, and `AI_ENABLED` feature flag through `apps/api`.

## Phase 6 — Next.js Frontend (`apps/web`)
- Build App Router UI with Tailwind CSS, TanStack Query, React Hook Form, Zod.
- Build reliable Sign-In page with 1-click demo role selector + credential autofill and manual login.
- Build all HRMS pages: Dashboard, Directory, Profile, Departments/Org Chart, Onboarding/Offboarding, Attendance/Shifts, Leave Management, Salary Components, Payroll Runs & Payslips, Performance Reviews, Documents, Audit Logs, Workforce Analytics, Settings/Permissions, and Contextual AI Assistant.

## Phase 7 — Automated Testing, CI/CD & Live Verification
- Vitest + Supertest API integration tests (auth, refresh rotation, RBAC, leave overlap, overnight attendance, duplicate payroll runs, failed integrations).
- pytest + HTTPX tests for Payroll (Decimal rounding), Analytics, and AI (prompt injection, unauthorized retrieval, tool permission violation).
- Vitest + React Testing Library frontend component tests.
- Playwright E2E tests covering login across roles and core HR/payroll/AI user flows.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`).
- Live verification of all services, seeded demo logins, and test suites.
