from unittest.mock import patch
from fastapi.testclient import TestClient
from app.main import INTERNAL_TOKEN, app

client = TestClient(app)


def test_analytics_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["service"] == "analytics"


def test_analytics_rbac_and_auth():
    r_unauth = client.get("/overview")
    assert r_unauth.status_code == 401

    r_forbidden = client.get(
        "/overview",
        headers={"x-internal-token": INTERNAL_TOKEN, "x-user-role": "EMPLOYEE"},
    )
    assert r_forbidden.status_code == 403


def test_analytics_success_and_db_failure():
    mock_data = {
        "totalHeadcount": 6,
        "statusBreakdown": {"ACTIVE": 6},
        "headcountByDepartment": [{"department": "Engineering", "headcount": 3}],
        "attendanceMetrics": {"totalSessions": 2, "totalWorkedHours": 17.5, "totalOvertimeHours": 1.5},
        "leaveSummary": {"APPROVED": 1},
        "payrollSummary": None,
        "viewerRole": "MANAGER",
    }
    with patch("app.main.fetch_workforce_overview", return_value=mock_data):
        r_ok = client.get(
            "/overview",
            headers={"x-internal-token": INTERNAL_TOKEN, "x-user-role": "MANAGER"},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["totalHeadcount"] == 6

    with patch("app.main.fetch_workforce_overview", side_effect=RuntimeError("DB down")):
        r_err = client.get(
            "/overview",
            headers={"x-internal-token": INTERNAL_TOKEN, "x-user-role": "ADMIN"},
        )
        assert r_err.status_code == 503
