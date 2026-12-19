# PeopleCore Security Threat Model

## 1. Security Boundaries

```mermaid
flowchart LR
    Browser["Untrusted Browser"] -->|TLS + CORS + Rate Limit| API["Express API Gateway (JWT + Zod + RBAC)"]
    API -->|Signed Internal Token| Py["Python Services (Payroll, Analytics, AI)"]
    API -->|Parameterized Prisma Queries| DB[("PostgreSQL + pgvector")]
```

## 2. STRIDE Threat Analysis & Mitigations

| Threat | Target | Mitigation |
|---|---|---|
| **Spoofing** | Auth / Session | Bcrypt password hashing (`cost>=10`), short-lived JWT access tokens (`15m`), opaque hashed refresh tokens with reuse detection revoking the entire token family. |
| **Tampering** | API Payloads / Payroll | Strict server-side Zod validation on every route; Python `Decimal` engine isolated behind `INTERNAL_SERVICE_TOKEN`; human approval lock prevents mutating finalized payroll runs. |
| **Repudiation** | HR & Payroll Actions | Immutable `AuditLog` entries capturing actor `userId`, role, action, target entity, IP/request ID, and metadata for auth, RBAC, payroll, and AI tool calls. |
| **Information Disclosure** | Compensation & AI RAG | Field-level RBAC filtering on `/employees` & `/compensation`; pre-retrieval SQL filtering (`minRole`, `departmentId`, `ownerEmployeeId`) in `DocumentEmbedding` pgvector queries; prompt-injection scanner blocks exfiltration phrases. |
| **Denial of Service** | API & AI Streaming | Express rate limiting, bounded LangGraph step/retry limits (`AI_MAX_RETRIES=2`), LLM provider timeouts (`15s`) with deterministic fallback, BullMQ concurrency caps. |
| **Elevation of Privilege** | RBAC & AI Tools | Server-side `requireRole` + resource ownership checks on every endpoint; MCP-compatible AI tools re-verify the caller's verified JWT role before execution; zero arbitrary SQL/shell/URL tools exist. |
