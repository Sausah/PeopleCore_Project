# PeopleCore Database Entity Relationship Diagram (ERD)

PeopleCore uses PostgreSQL 16 with the `pgvector` extension managed by Prisma ORM (`prisma/schema.prisma`).

```mermaid
erDiagram
    User ||--o| Employee : "has profile"
    User ||--o{ RefreshToken : "owns"
    User ||--o{ AuditLog : "performs"
    User ||--o{ AIConversation : "starts"

    Department ||--o{ Employee : "contains"
    Employee ||--o{ Employee : "manages (managerId)"
    Employee ||--o{ OnboardingTask : "assigned"
    Employee ||--o{ AttendanceRecord : "logs"
    Shift ||--o{ AttendanceRecord : "schedules"
    Employee ||--o{ LeaveBalance : "holds"
    LeaveType ||--o{ LeaveBalance : "defines"
    Employee ||--o{ LeaveRequest : "submits"
    LeaveType ||--o{ LeaveRequest : "categorizes"
    Employee ||--o{ SalaryComponent : "receives"
    Employee ||--o{ Payslip : "paid via"
    PayrollPeriod ||--o{ PayrollRun : "tracks"
    PayrollRun ||--o{ Payslip : "generates"
    Employee ||--o{ PerformanceReview : "evaluated in"
    Employee ||--o{ EmployeeDocument : "owns"
    DocumentEmbedding }o--o| EmployeeDocument : "chunks"
    AIConversation ||--o{ AIMessage : "contains"

    User {
        string id PK
        string email UK
        string passwordHash
        enum role
        boolean isActive
        datetime createdAt
    }

    RefreshToken {
        string id PK
        string userId FK
        string familyId
        string tokenHash UK
        datetime expiresAt
        datetime usedAt
        datetime revokedAt
    }

    Department {
        string id PK
        string name UK
        string code UK
        string managerId
    }

    Employee {
        string id PK
        string userId FK
        string employeeCode UK
        string firstName
        string lastName
        string departmentId FK
        string managerId FK
        string jobTitle
        enum employmentStatus
        date hireDate
    }

    AttendanceRecord {
        string id PK
        string employeeId FK
        string shiftId FK
        datetime clockIn
        datetime clockOut
        int workedMinutes
        int overtimeMinutes
        boolean isOvernight
    }

    LeaveRequest {
        string id PK
        string employeeId FK
        string leaveTypeId FK
        date startDate
        date endDate
        decimal totalDays
        enum status
        string reviewedById
    }

    SalaryComponent {
        string id PK
        string employeeId FK
        enum type
        string name
        decimal amount
        boolean isRecurring
        date effectiveFrom
    }

    PayrollPeriod {
        string id PK
        string name UK
        date startDate
        date endDate
        enum status
    }

    PayrollRun {
        string id PK
        string payrollPeriodId FK
        string idempotencyKey UK
        enum status
        decimal totalGross
        decimal totalNet
        string approvedById
        datetime approvedAt
    }

    Payslip {
        string id PK
        string payrollRunId FK
        string payrollPeriodId
        string employeeId FK
        decimal basicSalary
        decimal allowances
        decimal bonuses
        decimal overtimePay
        decimal unpaidLeaveDeduction
        decimal deductions
        decimal grossPay
        decimal netPay
    }

    DocumentEmbedding {
        string id PK
        string documentId FK
        int chunkIndex
        string content
        string minRole
        string departmentId
        vector embedding
    }
```

## Key Data Integrity Constraints

1. **Refresh Token Family**: `tokenHash` is unique; `usedAt` and `revokedAt` enable immediate detection of rotated-token replay and revocation of the entire `familyId`.
2. **Payroll Idempotency**: `PayrollRun.idempotencyKey` is unique, and `Payslip` enforces `@@unique([payrollPeriodId, employeeId])` so an employee can never be paid twice in the same period.
3. **Monetary Precision**: All currency and day-count columns use `Decimal(12, 2)` in PostgreSQL.
4. **Authorized Vector Storage**: `DocumentEmbedding` stores `minRole`, `departmentId`, and `ownerEmployeeId` metadata so SQL queries filter unauthorized chunks *before* vector distance ranking.
