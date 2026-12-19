from decimal import Decimal
from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field


class RoundingMode(str, Enum):
    ROUND_HALF_UP = "ROUND_HALF_UP"
    ROUND_HALF_EVEN = "ROUND_HALF_EVEN"


class PayrollItemInput(BaseModel):
    employee_id: str
    employee_code: str
    basic_salary: Decimal = Field(ge=Decimal("0"))
    allowances: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    bonuses: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    deductions: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    overtime_minutes: int = Field(default=0, ge=0)
    unpaid_leave_days: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    working_days_in_period: int = Field(default=22, ge=1, le=31)
    standard_monthly_hours: Decimal = Field(default=Decimal("176"), gt=Decimal("0"))
    overtime_multiplier: Decimal = Field(default=Decimal("1.50"), ge=Decimal("1"))


class PayrollBatchRequest(BaseModel):
    period_id: str
    rounding_mode: RoundingMode = RoundingMode.ROUND_HALF_UP
    decimal_places: int = Field(default=2, ge=0, le=4)
    items: List[PayrollItemInput]


class PayrollBreakdown(BaseModel):
    hourly_rate: str
    daily_rate: str
    overtime_hours: str
    rounding_mode: str


class PayrollItemResult(BaseModel):
    employee_id: str
    employee_code: str
    basic_salary: str
    allowances: str
    bonuses: str
    overtime_pay: str
    unpaid_leave_deduction: str
    deductions: str
    gross_pay: str
    net_pay: str
    breakdown: PayrollBreakdown


class PayrollBatchResponse(BaseModel):
    period_id: str
    employee_count: int
    total_gross: str
    total_net: str
    results: List[PayrollItemResult]
