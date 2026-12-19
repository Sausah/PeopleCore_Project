import os
from fastapi import FastAPI, Header, HTTPException
from .engine import calculate_batch_payroll
from .schemas import PayrollBatchRequest, PayrollBatchResponse

app = FastAPI(title="PeopleCore Payroll Engine", version="1.0.0")

INTERNAL_TOKEN = os.getenv(
    "INTERNAL_SERVICE_TOKEN", "dev-only-internal-service-token-replace-in-prod"
)


def verify_internal_token(x_internal_token: str | None) -> None:
    if not x_internal_token or x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


@app.get("/health")
def health():
    return {"status": "ok", "service": "payroll"}


@app.post("/calculate-batch", response_model=PayrollBatchResponse)
def calculate_batch(
    payload: PayrollBatchRequest,
    x_internal_token: str | None = Header(default=None),
):
    verify_internal_token(x_internal_token)
    return calculate_batch_payroll(payload)
