import os
from typing import Any, Dict, Optional
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from .graph.hr_graph import hr_workflow
from .tools.mcp_tools import MCP_TOOL_REGISTRY

app = FastAPI(title="PeopleCore AI & LangGraph Service", version="1.0.0")

INTERNAL_TOKEN = os.getenv(
    "INTERNAL_SERVICE_TOKEN", "dev-only-internal-service-token-replace-in-prod"
)
AI_ENABLED = os.getenv("AI_ENABLED", "true").lower() == "true"


def verify_internal_token(x_internal_token: str | None) -> None:
    if not x_internal_token or x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


class AIChatInput(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    conversation_id: str
    user_id: str
    role: str
    employee_id: Optional[str] = None
    department_id: Optional[str] = None
    idempotency_key: Optional[str] = None
    provider_override: Optional[str] = None


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai", "aiEnabled": AI_ENABLED}


@app.get("/mcp/tools")
def list_mcp_tools(x_internal_token: str | None = Header(default=None)):
    verify_internal_token(x_internal_token)
    serialized = [
        {
            "name": t["name"],
            "description": t["description"],
            "allowedRoles": sorted(list(t["allowedRoles"])),
            "requiresApproval": t["requiresApproval"],
            "inputSchema": t["inputSchema"],
        }
        for t in MCP_TOOL_REGISTRY.values()
    ]
    return {"tools": serialized}


@app.post("/chat")
async def run_chat(
    payload: AIChatInput,
    x_internal_token: str | None = Header(default=None),
) -> Dict[str, Any]:
    verify_internal_token(x_internal_token)
    if not AI_ENABLED:
        raise HTTPException(status_code=503, detail="AI assistant is disabled by feature flag")

    result = await hr_workflow.ainvoke(
        {
            "query": payload.query,
            "user_id": payload.user_id,
            "role": payload.role,
            "employee_id": payload.employee_id,
            "department_id": payload.department_id,
            "idempotency_key": payload.idempotency_key,
            "provider_override": payload.provider_override,
        },
        config={"configurable": {"thread_id": payload.conversation_id}},
    )

    return {
        "answer": result.get("answer", ""),
        "citations": result.get("citations", []),
        "toolCalls": result.get("tool_outputs", []),
        "pendingApproval": result.get("pending_approval"),
        "securityBlocked": bool(result.get("security_blocked", False)),
        "denialReason": result.get("denial_reason"),
        "promptVersion": result.get("prompt_version", "v1.0.0"),
        "providerUsed": result.get("provider_used", "mock"),
        "fallbackUsed": bool(result.get("fallback_used", False)),
    }
