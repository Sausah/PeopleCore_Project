# PeopleCore System Architecture

## 1. High-Level Multi-Service Architecture

PeopleCore separates user-facing presentation, transactional business/auth logic, asynchronous job processing, exact financial calculation, workforce analytics, and stateful AI orchestration into isolated services.

```mermaid
flowchart TB
    User["Browser / Client (Next.js App Router)"] -->|HTTPS / REST + SSE| Web["apps/web (Next.js :3000)"]
    Web -->|REST API + Bearer JWT| API["apps/api (Express.js :4000)"]

    API -->|Prisma ORM| PG[("PostgreSQL 16 + pgvector :5432")]
    API -->|Enqueue Jobs / Rate Limit| Redis[("Redis 7 :6379")]

    API -->|Internal Token + Decimal Payloads| Payroll["services/payroll (FastAPI :8001)"]
    API -->|Internal Token + Role Scope| Analytics["services/analytics (FastAPI :8002)"]
    API -->|Internal Token + User Context| AI["services/ai (FastAPI + LangGraph :8003)"]

    Worker["apps/worker (BullMQ)"] -->|Consume Queues| Redis
    Worker -->|Update Payslips / Exports| PG
    Worker -->|Trigger Batch Calculations| Payroll
    Worker -->|Index Policy Embeddings| AI

    Analytics -->|Read-only Aggregates| PG
    AI -->|Authorized Vector Retrieval| PG
    AI -->|Provider-Agnostic OpenAI / Mock| LLM["External OpenAI-Compatible API / Mock"]
```

## 2. Authentication & Refresh Token Rotation Flow

```mermaid
sequenceDiagram
    participant C as Client (Next.js)
    participant A as Express API
    participant DB as PostgreSQL

    C->>A: POST /api/v1/auth/login (email, password)
    A->>DB: Verify bcrypt hash, create RefreshTokenFamily
    A-->>C: Access JWT (15m) + Refresh Token (7d)

    C->>A: POST /api/v1/auth/refresh (refreshToken)
    A->>DB: Lookup tokenHash
    alt Token valid & unused
        A->>DB: Mark old token usedAt, issue rotated RefreshToken in same family
        A-->>C: New Access JWT + New Refresh Token
    else Token already used (Reuse Detected!)
        A->>DB: Revoke entire RefreshTokenFamily
        A-->>C: 401 Unauthorized (Session Compromised)
    end
```

## 3. Payroll Run & Human Approval Workflow

```mermaid
flowchart LR
    Draft["1. Create Payroll Period & Draft Run"] -->|Idempotency Key + Unique Period/Employee| Calc["2. Call Python Decimal Payroll Engine"]
    Calc -->|Store Line Items Transactionally| Pending["3. Awaiting Human Approval"]
    Pending -->|PAYROLL_SPECIALIST / ADMIN Approves| Finalized["4. Finalized & Locked"]
    Finalized -->|Enqueue BullMQ Job| Export["5. Generate Payslips & Mock Bank Export CSV/JSON"]
```

## 4. Bounded LangGraph AI HR Assistant Workflow

```mermaid
flowchart TD
    Input["User Query + Verified JWT Context"] --> Guard["Prompt Injection & PII Input Guard"]
    Guard -->|Blocked| Deny["Audit Log Denial + Safe Refusal"]
    Guard -->|Allowed| Router["LangGraph State Router"]
    Router -->|Policy/Knowledge Question| RAG["Role-Aware pgvector Retrieval"]
    Router -->|Action/Data Query| ToolCheck["MCP Tool Permission Check"]
    ToolCheck -->|Unauthorized| Deny
    ToolCheck -->|Authorized| ExecTool["Execute Bounded Tool (Max Retries=2)"]
    ToolCheck -->|Write/Consequential Action| Approval["Human Approval Checkpoint"]
    RAG --> Synth["Provider-Agnostic LLM / Deterministic Mock"]
    ExecTool --> Synth
    Approval -->|Approved| Synth
    Synth --> Stream["SSE Stream + Source Citations + Audit Log"]
```

## 5. Key Architectural Decisions

1. **Strict Financial Precision in Python**: All monetary computations execute inside `services/payroll` using Python's `decimal.Decimal` with explicit rounding modes (`ROUND_HALF_UP` / `ROUND_HALF_EVEN`), avoiding IEEE-754 floating-point drift.
2. **Idempotent Payroll Runs**: Each payroll run uses an explicit `idempotencyKey` and a database unique constraint on `(payrollPeriodId, employeeId)` in `Payslip` so repeated requests never create duplicate financial records.
3. **Zero Trust AI Boundary**: `apps/web` never connects directly to `services/ai`. `apps/api` authenticates the JWT, derives `userId`, `role`, `departmentId`, and `employeeId` server-side, and forwards signed internal headers to `services/ai`.
4. **Deterministic Mock AI Mode**: Setting `AI_PROVIDER=mock` (default for CI/demo) ensures zero external API key dependencies and reproducible tests while preserving the full OpenAI-compatible client interface and timeout fallback path.
