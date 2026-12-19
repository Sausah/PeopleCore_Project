# PeopleCore Demo Guide

> **Note**: All users, salaries, and financial exports in PeopleCore are 100% synthetic. No real banking or payment integrations exist.

## 1. Seeded Demo Accounts (Development Only)

When `ENABLE_DEMO_SEED=true`, `prisma/seed.ts` populates five ready-to-use demo accounts. No manual registration is required.

Default Demo Password: `PeopleCore@Demo2026!`

| Role | Email | Capabilities Highlighted |
|---|---|---|
| `ADMIN` | `admin@peoplecore.local` | Full platform access, RBAC settings, audit logs, payroll approval, AI tools |
| `HR_OFFICER` | `hr@peoplecore.local` | Employee directory CRUD, onboarding/offboarding, leave approvals, documents, analytics |
| `MANAGER` | `manager@peoplecore.local` | Team directory, direct-report leave approvals, attendance review, performance reviews |
| `PAYROLL_SPECIALIST` | `payroll@peoplecore.local` | Salary components, payroll runs, human approval gate, payslips, mock exports |
| `EMPLOYEE` | `employee@peoplecore.local` | Self-service profile, clock-in/out, leave requests, own payslips, AI HR assistant |

## 2. Recommended Demo Walkthrough

1. **Sign In**: Open `http://localhost:3000/login`. Use any quick-fill demo role pill or enter credentials manually.
2. **Directory & Org Chart**: Inspect role-scoped employee fields and department hierarchy.
3. **Attendance & Overnight Shift**: Log in as `employee@peoplecore.local` and record an overnight shift clock-in/out; verify duration and overtime minutes.
4. **Leave Overlap & Balance**: Submit a leave request, test overlapping dates (rejected), then log in as `manager@peoplecore.local` to approve and observe transactional balance deduction.
5. **Decimal Payroll Run & Human Approval**: Log in as `payroll@peoplecore.local`, run payroll for the active period, verify repeating the run is idempotent (no duplicate payslips), approve the run, and generate a mock export.
6. **AI HR Assistant**: Ask policy questions (returns cited RAG chunks), test asking for another employee's salary (blocked by RBAC guard), and test streaming/cancellation/feedback.
