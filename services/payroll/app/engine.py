from decimal import Decimal, ROUND_HALF_EVEN, ROUND_HALF_UP
from typing import List
from .schemas import (
    PayrollBatchRequest,
    PayrollBatchResponse,
    PayrollBreakdown,
    PayrollItemInput,
    PayrollItemResult,
    RoundingMode,
)

ROUNDING_MAP = {
    RoundingMode.ROUND_HALF_UP: ROUND_HALF_UP,
    RoundingMode.ROUND_HALF_EVEN: ROUND_HALF_EVEN,
}


def quantize_money(value: Decimal, decimal_places: int, mode: RoundingMode) -> Decimal:
    """Round monetary Decimal value deterministically without float conversion."""
    quantum = Decimal("1").scaleb(-decimal_places)
    return value.quantize(quantum, rounding=ROUNDING_MAP[mode])


def calculate_employee_payroll(
    item: PayrollItemInput,
    rounding_mode: RoundingMode = RoundingMode.ROUND_HALF_UP,
    decimal_places: int = 2,
) -> PayrollItemResult:
    """Compute exact Decimal payroll line items for a single employee."""
    basic = Decimal(item.basic_salary)
    allowances = Decimal(item.allowances)
    bonuses = Decimal(item.bonuses)
    fixed_deductions = Decimal(item.deductions)

    hourly_rate = basic / Decimal(item.standard_monthly_hours)
    daily_rate = basic / Decimal(item.working_days_in_period)

    overtime_hours = Decimal(item.overtime_minutes) / Decimal("60")
    overtime_pay_raw = overtime_hours * hourly_rate * Decimal(item.overtime_multiplier)
    unpaid_leave_raw = Decimal(item.unpaid_leave_days) * daily_rate

    basic_q = quantize_money(basic, decimal_places, rounding_mode)
    allowances_q = quantize_money(allowances, decimal_places, rounding_mode)
    bonuses_q = quantize_money(bonuses, decimal_places, rounding_mode)
    overtime_q = quantize_money(overtime_pay_raw, decimal_places, rounding_mode)
    unpaid_q = quantize_money(unpaid_leave_raw, decimal_places, rounding_mode)
    deductions_q = quantize_money(fixed_deductions, decimal_places, rounding_mode)

    gross_pay = quantize_money(
        basic_q + allowances_q + bonuses_q + overtime_q,
        decimal_places,
        rounding_mode,
    )
    net_raw = gross_pay - unpaid_q - deductions_q
    net_pay = quantize_money(
        net_raw if net_raw > Decimal("0") else Decimal("0"),
        decimal_places,
        rounding_mode,
    )

    return PayrollItemResult(
        employee_id=item.employee_id,
        employee_code=item.employee_code,
        basic_salary=f"{basic_q:.{decimal_places}f}",
        allowances=f"{allowances_q:.{decimal_places}f}",
        bonuses=f"{bonuses_q:.{decimal_places}f}",
        overtime_pay=f"{overtime_q:.{decimal_places}f}",
        unpaid_leave_deduction=f"{unpaid_q:.{decimal_places}f}",
        deductions=f"{deductions_q:.{decimal_places}f}",
        gross_pay=f"{gross_pay:.{decimal_places}f}",
        net_pay=f"{net_pay:.{decimal_places}f}",
        breakdown=PayrollBreakdown(
            hourly_rate=f"{quantize_money(hourly_rate, 4, rounding_mode):.4f}",
            daily_rate=f"{quantize_money(daily_rate, 4, rounding_mode):.4f}",
            overtime_hours=f"{quantize_money(overtime_hours, 2, rounding_mode):.2f}",
            rounding_mode=rounding_mode.value,
        ),
    )


def calculate_batch_payroll(req: PayrollBatchRequest) -> PayrollBatchResponse:
    """Compute batch payroll results and aggregate exact Decimal totals."""
    results: List[PayrollItemResult] = []
    total_gross = Decimal("0")
    total_net = Decimal("0")

    for item in req.items:
        res = calculate_employee_payroll(item, req.rounding_mode, req.decimal_places)
        results.append(res)
        total_gross += Decimal(res.gross_pay)
        total_net += Decimal(res.net_pay)

    total_gross_q = quantize_money(total_gross, req.decimal_places, req.rounding_mode)
    total_net_q = quantize_money(total_net, req.decimal_places, req.rounding_mode)

    return PayrollBatchResponse(
        period_id=req.period_id,
        employee_count=len(results),
        total_gross=f"{total_gross_q:.{req.decimal_places}f}",
        total_net=f"{total_net_q:.{req.decimal_places}f}",
        results=results,
    )
