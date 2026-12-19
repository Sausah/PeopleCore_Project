# PeopleCore Testing Guide

## 1. Test Pyramid & Frameworks

| Layer | Target | Tooling | Location |
|---|---|---|---|
| Frontend Unit & UI | Components, forms, validation | Vitest + React Testing Library | `apps/web/tests/` |
| Backend API Integration | Auth, RBAC, DB transactions, failure cases | Vitest + Supertest | `apps/api/tests/` |
| Payroll Engine | `Decimal` precision, rounding, overtime, unpaid leave | `pytest` + `httpx` | `services/payroll/tests/` |
| Analytics Service | Aggregations & auth header checks | `pytest` + `httpx` | `services/analytics/tests/` |
| AI & Security | Prompt injection, unauthorized RAG retrieval, tool RBAC | `pytest` + `httpx` | `services/ai/tests/` |
| End-to-End | Real browser login, HR, payroll, and AI flows | Playwright | `e2e/` |

## 2. Running Test Suites

```bash
# Workspace Node/TS tests (API + Web + Worker)
npm test

# Python Payroll tests
pytest services/payroll/tests

# Python Analytics tests
pytest services/analytics/tests

# Python AI & Security tests
pytest services/ai/tests

# End-to-End Playwright tests
npx playwright test
```

## 3. Mandatory Edge Cases Covered
- Refresh token rotation & family revocation on reuse
- Role-based and resource-level authorization denials (`403 Forbidden`)
- Overnight shift crossing midnight + overtime computation
- Overlapping leave request rejection & transactional balance rollback
- Payroll rounding modes (`ROUND_HALF_UP`, `ROUND_HALF_EVEN`)
- Duplicate payroll run idempotency
- Failed external service / AI timeout fallback to deterministic mock
- AI prompt injection and unauthorized salary retrieval prevention
