from decimal import Decimal
from fastapi.testclient import TestClient
from app.engine import calculate_batch_payroll, calculate_employee_payroll
from app.main import INTERNAL_TOKEN, app
from app.schemas import PayrollBatchRequest, PayrollItemInput, RoundingMode

client = TestClient(app)


def test_decimal_rounding_half_up_vs_half_even():
    # 1000.00 / 176 * 1.50 -> create exact tie at 0.005 via custom standard_monthly_hours
    item = PayrollItemInput(
        employee_id="emp-1",
        employee_code="PC-001",
        basic_salary=Decimal("100.00"),
        standard_monthly_hours=Decimal("100"),
        overtime_minutes=3,  # 0.05 hours * 1.00 * 1.50 = 0.075 (exact half-way at 3rd decimal!)
        overtime_multiplier=Decimal("1.50"),
    )

    res_up = calculate_employee_payroll(item, RoundingMode.ROUND_HALF_UP, 2)
    res_even = calculate_employee_payroll(item, RoundingMode.ROUND_HALF_EVEN, 2)

    assert res_up.overtime_pay == "0.08"
    assert res_even.overtime_pay == "0.08"

    # Tie at .025 (even digit 2): HALF_UP -> 0.03, HALF_EVEN -> 0.02
    item_even_tie = PayrollItemInput(
        employee_id="emp-2",
        employee_code="PC-002",
        basic_salary=Decimal("100.00"),
        standard_monthly_hours=Decimal("100"),
        overtime_minutes=1,  # 1/60 * 1.5 = 0.025 exact
        overtime_multiplier=Decimal("1.50"),
    )
    res_up2 = calculate_employee_payroll(item_even_tie, RoundingMode.ROUND_HALF_UP, 2)
    res_even2 = calculate_employee_payroll(item_even_tie, RoundingMode.ROUND_HALF_EVEN, 2)
    assert res_up2.overtime_pay == "0.03"
    assert res_even2.overtime_pay == "0.02"


def test_unpaid_leave_and_net_pay_floor():
    item = PayrollItemInput(
        employee_id="emp-3",
        employee_code="PC-003",
        basic_salary=Decimal("2200.00"),
        allowances=Decimal("300.00"),
        bonuses=Decimal("100.00"),
        deductions=Decimal("400.00"),
        overtime_minutes=0,
        unpaid_leave_days=Decimal("2"),
        working_days_in_period=22,
    )
    res = calculate_employee_payroll(item)
    assert res.gross_pay == "2600.00"
    assert res.unpaid_leave_deduction == "200.00"
    assert res.net_pay == "2000.00"


def test_api_auth_and_batch_calculation():
    resp_unauth = client.post(
        "/calculate-batch",
        json={"period_id": "p1", "items": []},
    )
    assert resp_unauth.status_code == 401

    resp_ok = client.post(
        "/calculate-batch",
        headers={"x-internal-token": INTERNAL_TOKEN},
        json={
            "period_id": "p1",
            "rounding_mode": "ROUND_HALF_UP",
            "items": [
                {
                    "employee_id": "e1",
                    "employee_code": "PC-1001",
                    "basic_salary": "8800.00",
                    "allowances": "500.00",
                    "bonuses": "0.00",
                    "deductions": "1000.00",
                    "overtime_minutes": 60,
                    "unpaid_leave_days": "0",
                }
            ],
        },
    )
    assert resp_ok.status_code == 200
    body = resp_ok.json()
    assert body["employee_count"] == 1
    assert body["results"][0]["overtime_pay"] == "75.00"
    assert body["results"][0]["gross_pay"] == "9375.00"
    assert body["results"][0]["net_pay"] == "8375.00"
