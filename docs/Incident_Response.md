# PeopleCore Incident Response Playbook

## 1. Severity Levels
- **SEV-1 (Critical)**: Unauthorized data access, refresh-token compromise, payroll calculation integrity defect, or full outage.
- **SEV-2 (High)**: Single-service degradation (AI timeout, BullMQ backlog), elevated 5xx error rate.
- **SEV-3 (Medium)**: Non-critical UI defect or transient integration failure with active fallback.

## 2. Playbooks

### A. Suspected Session / Token Compromise
1. Inspect `AuditLog` for `AUTH_TOKEN_REUSE_DETECTED` or anomalous IP activity.
2. Refresh token rotation automatically revokes the affected `familyId`. For account-wide containment, set `User.isActive = false` and revoke all `RefreshToken` rows for the `userId`.
3. Rotate `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` if signing keys are suspected compromised.

### B. AI Service Abuse / Prompt Injection / Provider Failure
1. Toggle `AI_ENABLED=false` in environment/settings to immediately disable AI routes while keeping core HRMS online.
2. Inspect `AuditLog` entries with `action = "AI_SECURITY_BLOCKED"` or `"AI_TOOL_DENIED"`.
3. If an external OpenAI-compatible provider fails or exceeds SLA, set `AI_PROVIDER=mock` to switch cleanly to deterministic fallback.

### C. Payroll Run Discrepancy
1. Do **not** approve/finalize a suspect `DRAFT` or `PENDING_APPROVAL` run.
2. Inspect `PayrollRun.metadata` and `AuditLog` entries linked to the run ID.
3. Re-run calculation after correcting input salary components/attendance; idempotency prevents duplicate payslips.
