# PeopleCore REST & Streaming API Documentation

Base URL (Local Development): `http://localhost:4000/api/v1`

All protected routes require `Authorization: Bearer <accessToken>`. All inputs are validated server-side with Zod; invalid payloads return `400 Bad Request` with structured field errors.

## 1. Health & Readiness
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Process liveness probe (`200 OK`) |
| `GET` | `/ready` | Verifies PostgreSQL & Redis connectivity (`200 OK` or `503`) |

## 2. Authentication (`/auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/login` | Public | Verify credentials, issue access JWT + rotating refresh token |
| `POST` | `/auth/refresh` | Public | Rotate refresh token; revokes entire token family on reuse |
| `POST` | `/auth/logout` | Bearer | Revoke current refresh token family |
| `GET` | `/auth/me` | Bearer | Return authenticated user, role, permissions, and employee profile |

## 3. Employees, Departments & Org Chart
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET` | `/employees` | All authenticated (field-scoped) | Search, filter, paginate directory |
| `GET` | `/employees/:id` | Admin, HR, Manager (reports), Self | View employee profile |
| `POST` | `/employees` | `ADMIN`, `HR_OFFICER` | Create employee & linked user account |
| `PATCH` | `/employees/:id` | `ADMIN`, `HR_OFFICER`, Self (limited fields) | Update profile |
| `GET` | `/departments` | All authenticated | List departments |
| `POST` | `/departments` | `ADMIN`, `HR_OFFICER` | Create department |
| `GET` | `/org-chart` | All authenticated | Hierarchical reporting tree |

## 4. Onboarding & Offboarding (`/workflows`)
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET` | `/workflows/tasks` | Admin, HR, Manager (reports), Self | List onboarding/offboarding tasks |
| `POST` | `/workflows/onboarding/:employeeId/init` | `ADMIN`, `HR_OFFICER` | Initialize onboarding checklist |
| `POST` | `/workflows/offboarding/:employeeId/init` | `ADMIN`, `HR_OFFICER` | Initialize offboarding checklist |
| `PATCH` | `/workflows/tasks/:taskId` | Assigned / `ADMIN` / `HR_OFFICER` | Update task status |
| `POST` | `/workflows/offboarding/:employeeId/finalize` | `ADMIN`, `HR_OFFICER` | Transactionally deactivate access & mark terminated |

## 5. Shifts & Attendance
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET` | `/shifts` | All authenticated | List configured shifts (including overnight) |
| `POST` | `/shifts` | `ADMIN`, `HR_OFFICER` | Create shift definition |
| `GET` | `/attendance` | Role-scoped | Query attendance logs |
| `POST` | `/attendance/clock-in` | All authenticated | Record clock-in against shift |
| `POST` | `/attendance/clock-out` | All authenticated | Record clock-out; computes overnight & overtime minutes |

## 6. Leave Management
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET` | `/leaves/types` | All authenticated | List leave types |
| `GET` | `/leaves/balances` | Self / Manager (reports) / HR / Admin | View leave balances |
| `GET` | `/leaves/requests` | Role-scoped | List leave requests |
| `POST` | `/leaves/requests` | All authenticated | Submit leave request (checks overlaps & balance) |
| `POST` | `/leaves/requests/:id/decision` | `ADMIN`, `HR_OFFICER`, `MANAGER` (direct reports) | Approve or reject transactionally |

## 7. Compensation, Payroll & Payslips
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET` | `/compensation` | `ADMIN`, `PAYROLL_SPECIALIST`, `HR_OFFICER`, Self (own) | View salary components |
| `POST` | `/compensation` | `ADMIN`, `PAYROLL_SPECIALIST` | Add salary component |
| `GET` | `/payroll/periods` | `ADMIN`, `PAYROLL_SPECIALIST`, `HR_OFFICER` | List payroll periods |
| `POST` | `/payroll/periods` | `ADMIN`, `PAYROLL_SPECIALIST` | Create payroll period |
| `POST` | `/payroll/runs` | `ADMIN`, `PAYROLL_SPECIALIST` | Execute idempotent draft payroll run via Python engine |
| `POST` | `/payroll/runs/:id/approve` | `ADMIN`, `PAYROLL_SPECIALIST` | Human approval gate to finalize & lock payroll run |
| `POST` | `/payroll/runs/:id/export-mock` | `ADMIN`, `PAYROLL_SPECIALIST` | Enqueue BullMQ mock bank CSV/JSON export (no real bank transfers) |
| `GET` | `/payslips` | `ADMIN`, `PAYROLL_SPECIALIST`, Self (own) | List payslips |

## 8. Performance Reviews, Documents, Analytics, Audit & Settings
| Method | Endpoint | Allowed Roles | Description |
|---|---|---|---|
| `GET/POST/PATCH` | `/reviews` | Role-scoped | Review cycles & evaluations |
| `GET/POST` | `/documents` | Role/visibility-scoped | Document metadata & policy indexing |
| `GET` | `/analytics/overview` | `ADMIN`, `HR_OFFICER`, `PAYROLL_SPECIALIST`, `MANAGER` | Proxied Python analytics overview |
| `GET` | `/audit-logs` | `ADMIN`, `HR_OFFICER` | Paginated immutable audit log |
| `GET/PATCH` | `/settings` | `ADMIN` (write), All (read non-sensitive) | System settings & RBAC matrix |

## 9. AI HR Assistant (`/ai`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/ai/conversations` | List current user's conversations |
| `GET` | `/ai/conversations/:id/messages` | Fetch message history + citations |
| `POST` | `/ai/chat/stream` | SSE streaming response via LangGraph & authorized RAG |
| `POST` | `/ai/runs/:runId/approve` | Confirm or reject a pending human-approval AI workflow action |
| `POST` | `/ai/messages/:id/feedback` | Record thumbs up/down feedback |
