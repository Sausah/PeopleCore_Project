import os
import uuid
from typing import Any, Dict, List, Optional, Set
import psycopg

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://peoplecore:peoplecore_dev_password_change_me@localhost:5432/peoplecore_db",
)


def _clean_db_url(url: str) -> str:
    return url.split("?")[0]


class ToolPermissionError(PermissionError):
    pass


MCP_TOOL_REGISTRY: Dict[str, Dict[str, Any]] = {
    "get_my_leave_balance": {
        "name": "get_my_leave_balance",
        "description": "Read the authenticated employee's leave balances for the current year.",
        "allowedRoles": {"EMPLOYEE", "MANAGER", "PAYROLL_SPECIALIST", "HR_OFFICER", "ADMIN"},
        "requiresApproval": False,
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    "get_my_attendance_summary": {
        "name": "get_my_attendance_summary",
        "description": "Read the authenticated employee's recent worked and overtime hours.",
        "allowedRoles": {"EMPLOYEE", "MANAGER", "PAYROLL_SPECIALIST", "HR_OFFICER", "ADMIN"},
        "requiresApproval": False,
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    "get_workforce_headcount": {
        "name": "get_workforce_headcount",
        "description": "Read department headcount summary (authorized roles only).",
        "allowedRoles": {"MANAGER", "PAYROLL_SPECIALIST", "HR_OFFICER", "ADMIN"},
        "requiresApproval": False,
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    "get_payroll_summary": {
        "name": "get_payroll_summary",
        "description": "Read aggregate payroll run totals (ADMIN and PAYROLL_SPECIALIST only).",
        "allowedRoles": {"PAYROLL_SPECIALIST", "ADMIN"},
        "requiresApproval": False,
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    "draft_leave_request": {
        "name": "draft_leave_request",
        "description": "Prepare a leave request proposal requiring explicit human approval before submission.",
        "allowedRoles": {"EMPLOYEE", "MANAGER", "PAYROLL_SPECIALIST", "HR_OFFICER", "ADMIN"},
        "requiresApproval": True,
        "inputSchema": {
            "type": "object",
            "properties": {
                "startDate": {"type": "string"},
                "endDate": {"type": "string"},
                "reason": {"type": "string"},
            },
        },
    },
}


def check_tool_permission(tool_name: str, role: str) -> Dict[str, Any]:
    tool = MCP_TOOL_REGISTRY.get(tool_name)
    if not tool:
        raise ValueError(f"Unknown MCP tool: {tool_name}")
    allowed: Set[str] = tool["allowedRoles"]
    if role not in allowed:
        raise ToolPermissionError(
            f"Permission denied: role {role} cannot invoke MCP tool '{tool_name}'"
        )
    return tool


def execute_mcp_tool(
    tool_name: str,
    role: str,
    employee_id: Optional[str],
    args: Optional[Dict[str, Any]] = None,
    db_url: Optional[str] = None,
) -> Dict[str, Any]:
    tool_meta = check_tool_permission(tool_name, role)
    args = args or {}

    if tool_name == "draft_leave_request":
        return {
            "tool": tool_name,
            "requiresApproval": True,
            "pendingApproval": {
                "actionId": str(uuid.uuid4()),
                "type": "CREATE_LEAVE_REQUEST",
                "title": "Submit Leave Request",
                "payload": {
                    "startDate": args.get("startDate", "2026-12-28"),
                    "endDate": args.get("endDate", "2026-12-29"),
                    "reason": args.get("reason", "AI-assisted leave request"),
                },
            },
            "summary": "Prepared a 2-day leave request proposal awaiting your confirmation.",
        }

    conn_str = _clean_db_url(db_url or DATABASE_URL)
    with psycopg.connect(conn_str, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            if tool_name == "get_my_leave_balance":
                if not employee_id:
                    return {"tool": tool_name, "summary": "No employee profile linked."}
                cur.execute(
                    """
                    SELECT lt.name, (lb.allocated - lb.used)::text
                    FROM "LeaveBalance" lb
                    JOIN "LeaveType" lt ON lt.id = lb."leaveTypeId"
                    WHERE lb."employeeId" = %s AND lb.year = 2026
                    ORDER BY lt.name
                    """,
                    (employee_id,),
                )
                rows = cur.fetchall()
                summary = ", ".join(f"{r[0]}: {r[1]} days remaining" for r in rows) or "No balances found."
                return {"tool": tool_name, "summary": summary, "requiresApproval": False}

            if tool_name == "get_my_attendance_summary":
                if not employee_id:
                    return {"tool": tool_name, "summary": "No employee profile linked."}
                cur.execute(
                    """
                    SELECT COUNT(*)::int, COALESCE(SUM("workedMinutes"), 0)::int, COALESCE(SUM("overtimeMinutes"), 0)::int
                    FROM "AttendanceRecord"
                    WHERE "employeeId" = %s
                    """,
                    (employee_id,),
                )
                r = cur.fetchone() or (0, 0, 0)
                return {
                    "tool": tool_name,
                    "summary": f"{r[0]} logged sessions, {round(r[1]/60, 2)}h worked, {round(r[2]/60, 2)}h overtime.",
                    "requiresApproval": False,
                }

            if tool_name == "get_workforce_headcount":
                cur.execute(
                    """
                    SELECT d.name, COUNT(e.id)::int
                    FROM "Department" d
                    LEFT JOIN "Employee" e ON e."departmentId" = d.id AND e."employmentStatus" != 'TERMINATED'
                    GROUP BY d.name
                    ORDER BY d.name
                    """
                )
                rows = cur.fetchall()
                summary = ", ".join(f"{r[0]}: {r[1]}" for r in rows)
                return {"tool": tool_name, "summary": f"Active headcount — {summary}", "requiresApproval": False}

            if tool_name == "get_payroll_summary":
                cur.execute(
                    """
                    SELECT COUNT(*)::int, COALESCE(SUM("totalNet"), 0)::text
                    FROM "PayrollRun"
                    """
                )
                r = cur.fetchone() or (0, "0.00")
                return {
                    "tool": tool_name,
                    "summary": f"{r[0]} total payroll run(s), cumulative net pay {r[1]}.",
                    "requiresApproval": False,
                }

    return {"tool": tool_meta["name"], "summary": "Completed.", "requiresApproval": False}
