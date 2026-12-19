from typing import Any, Dict, List, Optional, TypedDict
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from ..llm.provider import generate_completion
from ..prompts.registry import PROMPT_VERSION, build_system_prompt
from ..rag.retriever import retrieve_authorized_chunks
from ..security.guards import inspect_prompt_security
from ..tools.mcp_tools import ToolPermissionError, execute_mcp_tool


class HRGraphState(TypedDict, total=False):
    query: str
    user_id: str
    role: str
    employee_id: Optional[str]
    department_id: Optional[str]
    idempotency_key: Optional[str]
    provider_override: Optional[str]
    security_blocked: bool
    denial_reason: Optional[str]
    intent: str
    selected_tool: Optional[str]
    citations: List[Dict[str, Any]]
    tool_outputs: List[Dict[str, Any]]
    pending_approval: Optional[Dict[str, Any]]
    retries: int
    max_retries: int
    answer: str
    provider_used: str
    fallback_used: bool
    prompt_version: str


def node_security_guard(state: HRGraphState) -> HRGraphState:
    allowed, reason = inspect_prompt_security(state["query"], state["role"])
    if not allowed:
        return {
            "security_blocked": True,
            "denial_reason": reason,
            "answer": reason or "Request blocked by security policy.",
            "citations": [],
            "tool_outputs": [],
            "prompt_version": PROMPT_VERSION,
        }
    return {"security_blocked": False, "denial_reason": None, "retries": 0, "max_retries": 2}


def route_after_guard(state: HRGraphState) -> str:
    if state.get("security_blocked"):
        return "blocked"
    return "classify"


def node_classify_intent(state: HRGraphState) -> HRGraphState:
    q = state["query"].lower()
    if any(k in q for k in ["draft leave", "apply for leave", "request leave", "take leave"]):
        return {"intent": "tool", "selected_tool": "draft_leave_request"}
    if any(k in q for k in ["payroll summary", "total payroll", "payroll run"]):
        return {"intent": "tool", "selected_tool": "get_payroll_summary"}
    if any(k in q for k in ["headcount", "employees per department", "department count"]):
        return {"intent": "tool", "selected_tool": "get_workforce_headcount"}
    if any(k in q for k in ["my leave", "leave balance", "remaining leave", "pto balance"]):
        return {"intent": "tool", "selected_tool": "get_my_leave_balance"}
    if any(k in q for k in ["my attendance", "my overtime", "worked hours"]):
        return {"intent": "tool", "selected_tool": "get_my_attendance_summary"}
    return {"intent": "rag", "selected_tool": None}


def route_after_classify(state: HRGraphState) -> str:
    return "run_tool" if state.get("intent") == "tool" else "rag_retrieve"


def node_rag_retrieve(state: HRGraphState) -> HRGraphState:
    try:
        chunks = retrieve_authorized_chunks(
            query=state["query"],
            role=state["role"],
            employee_id=state.get("employee_id"),
            department_id=state.get("department_id"),
            limit=3,
        )
        return {"citations": chunks, "tool_outputs": []}
    except Exception:
        return {"citations": [], "tool_outputs": []}


def node_run_tool(state: HRGraphState) -> HRGraphState:
    tool_name = state.get("selected_tool")
    if not tool_name:
        return {"tool_outputs": [], "citations": []}

    try:
        result = execute_mcp_tool(
            tool_name=tool_name,
            role=state["role"],
            employee_id=state.get("employee_id"),
        )
        return {
            "tool_outputs": [result],
            "pending_approval": result.get("pendingApproval"),
            "citations": [],
        }
    except ToolPermissionError as exc:
        return {
            "security_blocked": True,
            "denial_reason": str(exc),
            "tool_outputs": [],
            "citations": [],
            "answer": str(exc),
        }
    except Exception as exc:
        retries = state.get("retries", 0) + 1
        return {
            "retries": retries,
            "tool_outputs": [{"tool": tool_name, "summary": f"Tool execution error: {str(exc)}"}],
            "citations": [],
        }


async def node_synthesize(state: HRGraphState) -> HRGraphState:
    if state.get("security_blocked") and state.get("answer"):
        return {"prompt_version": PROMPT_VERSION, "provider_used": "guard", "fallback_used": False}

    sys_prompt = build_system_prompt(state["role"], state.get("department_id"))
    llm_res = await generate_completion(
        system_prompt=sys_prompt,
        user_query=state["query"],
        role=state["role"],
        citations=state.get("citations", []),
        tool_outputs=state.get("tool_outputs", []),
        pending_approval=state.get("pending_approval"),
        provider_override=state.get("provider_override"),
    )
    return {
        "answer": llm_res.text,
        "provider_used": llm_res.provider_used,
        "fallback_used": llm_res.fallback_used,
        "prompt_version": PROMPT_VERSION,
    }


def build_hr_graph():
    graph = StateGraph(HRGraphState)
    graph.add_node("security_guard", node_security_guard)
    graph.add_node("classify_intent", node_classify_intent)
    graph.add_node("rag_retrieve", node_rag_retrieve)
    graph.add_node("run_tool", node_run_tool)
    graph.add_node("synthesize", node_synthesize)

    graph.set_entry_point("security_guard")
    graph.add_conditional_edges(
        "security_guard",
        route_after_guard,
        {"blocked": "synthesize", "classify": "classify_intent"},
    )
    graph.add_conditional_edges(
        "classify_intent",
        route_after_classify,
        {"run_tool": "run_tool", "rag_retrieve": "rag_retrieve"},
    )
    graph.add_edge("rag_retrieve", "synthesize")
    graph.add_edge("run_tool", "synthesize")
    graph.add_edge("synthesize", END)

    checkpointer = MemorySaver()
    return graph.compile(checkpointer=checkpointer)


hr_workflow = build_hr_graph()
