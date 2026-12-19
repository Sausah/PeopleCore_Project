import os
from typing import Any, Dict, List
import psycopg
from fastapi import FastAPI, Header, HTTPException

app = FastAPI(title="PeopleCore Workforce Analytics", version="1.0.0")

INTERNAL_TOKEN = os.getenv(
    "INTERNAL_SERVICE_TOKEN", "dev-only-internal-service-token-replace-in-prod"
)
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://peoplecore:peoplecore_dev_password_change_me@localhost:5432/peoplecore_db",
)


def verify_internal_token(x_internal_token: str | None) -> None:
    if not x_internal_token or x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


def _clean_db_url(url: str) -> str:
    return url.split("?")[0]


def fetch_workforce_overview(role: str, include_payroll: bool) -> Dict[str, Any]:
    with psycopg.connect(_clean_db_url(DATABASE_URL), prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT "employmentStatus", COUNT(*)::int
                FROM "Employee"
                GROUP BY "employmentStatus"
                """
            )
            status_counts = {row[0]: row[1] for row in cur.fetchall()}

            cur.execute(
                """
                SELECT d.name, COUNT(e.id)::int
                FROM "Department" d
                LEFT JOIN "Employee" e ON e."departmentId" = d.id AND e."employmentStatus" != 'TERMINATED'
                GROUP BY d.id, d.name
                ORDER BY d.name ASC
                """
            )
            headcount_by_department: List[Dict[str, Any]] = [
                {"department": row[0], "headcount": row[1]} for row in cur.fetchall()
            ]

            cur.execute(
                """
                SELECT
                  COUNT(*)::int,
                  COALESCE(SUM("workedMinutes"), 0)::int,
                  COALESCE(SUM("overtimeMinutes"), 0)::int
                FROM "AttendanceRecord"
                """
            )
            att_row = cur.fetchone() or (0, 0, 0)

            cur.execute(
                """
                SELECT status, COUNT(*)::int
                FROM "LeaveRequest"
                GROUP BY status
                """
            )
            leave_summary = {row[0]: row[1] for row in cur.fetchall()}

            payroll_summary = None
            if include_payroll:
                cur.execute(
                    """
                    SELECT
                      COUNT(*)::int,
                      COALESCE(SUM("totalGross"), 0)::text,
                      COALESCE(SUM("totalNet"), 0)::text
                    FROM "PayrollRun"
                    WHERE status = 'APPROVED'
                    """
                )
                p_row = cur.fetchone() or (0, "0.00", "0.00")
                payroll_summary = {
                    "approvedRuns": p_row[0],
                    "totalApprovedGross": p_row[1],
                    "totalApprovedNet": p_row[2],
                }

    total_headcount = sum(v for k, v in status_counts.items() if k != "TERMINATED")
    return {
        "totalHeadcount": total_headcount,
        "statusBreakdown": status_counts,
        "headcountByDepartment": headcount_by_department,
        "attendanceMetrics": {
            "totalSessions": att_row[0],
            "totalWorkedHours": round(att_row[1] / 60, 2),
            "totalOvertimeHours": round(att_row[2] / 60, 2),
        },
        "leaveSummary": leave_summary,
        "payrollSummary": payroll_summary,
        "viewerRole": role,
    }


@app.get("/health")
def health():
    return {"status": "ok", "service": "analytics"}


@app.get("/overview")
def overview(
    x_internal_token: str | None = Header(default=None),
    x_user_role: str = Header(default="MANAGER"),
):
    verify_internal_token(x_internal_token)
    allowed_roles = {"ADMIN", "HR_OFFICER", "PAYROLL_SPECIALIST", "MANAGER"}
    if x_user_role not in allowed_roles:
        raise HTTPException(status_code=403, detail="Role not authorized for analytics")

    include_payroll = x_user_role in {"ADMIN", "PAYROLL_SPECIALIST"}
    try:
        return fetch_workforce_overview(x_user_role, include_payroll)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Analytics query failed: {str(exc)}")
