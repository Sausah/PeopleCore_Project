import os
from typing import Any, Dict, List, Optional
import httpx

AI_PROVIDER = os.getenv("AI_PROVIDER", "mock").lower()
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
AI_MODEL = os.getenv("AI_MODEL", "gpt-4o-mini")
AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS", "15"))


class LLMResponse:
    def __init__(self, text: str, provider_used: str, fallback_used: bool = False):
        self.text = text
        self.provider_used = provider_used
        self.fallback_used = fallback_used


def _deterministic_mock_completion(
    user_query: str,
    role: str,
    citations: List[Dict[str, Any]],
    tool_outputs: List[Dict[str, Any]],
    pending_approval: Optional[Dict[str, Any]] = None,
) -> str:
    parts: List[str] = []

    if pending_approval:
        parts.append(
            f"I have prepared a **{pending_approval['title']}** proposal (Action ID: `{pending_approval['actionId']}`). "
            f"Please review and click **Approve Action** to submit it."
        )

    if tool_outputs:
        for t in tool_outputs:
            parts.append(f"**{t['tool']}**: {t['summary']}")

    if citations:
        top = citations[0]
        parts.append(
            f"According to **{top['title']}** {top['citation']}: {top['content']}"
        )

    if not parts:
        parts.append(
            f"Hello ({role}). I can help you check your leave balance, attendance/overtime summary, HR policies, or draft a leave request."
        )

    return "\n\n".join(parts)


async def generate_completion(
    system_prompt: str,
    user_query: str,
    role: str,
    citations: List[Dict[str, Any]],
    tool_outputs: List[Dict[str, Any]],
    pending_approval: Optional[Dict[str, Any]] = None,
    provider_override: Optional[str] = None,
) -> LLMResponse:
    provider = (provider_override or AI_PROVIDER).lower()
    if provider == "mock" or not OPENAI_API_KEY:
        return LLMResponse(
            text=_deterministic_mock_completion(
                user_query, role, citations, tool_outputs, pending_approval
            ),
            provider_used="mock",
            fallback_used=False,
        )

    context_lines = [
        f"Source {c['citation']} ({c['title']}): {c['content']}" for c in citations
    ]
    tool_lines = [f"Tool {t['tool']}: {t['summary']}" for t in tool_outputs]
    augmented_user = (
        f"User Query: {user_query}\n\n"
        f"Authorized Context:\n" + ("\n".join(context_lines) or "None") + "\n\n"
        f"Tool Outputs:\n" + ("\n".join(tool_lines) or "None")
    )

    try:
        async with httpx.AsyncClient(timeout=AI_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{OPENAI_BASE_URL}/chat/completions",
                headers={
                    "Authorization": f"Bearer {OPENAI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": AI_MODEL,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": augmented_user},
                    ],
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            return LLMResponse(text=content, provider_used="openai", fallback_used=False)
    except Exception:
        # Bounded provider timeout / outage fallback to deterministic mock
        return LLMResponse(
            text=_deterministic_mock_completion(
                user_query, role, citations, tool_outputs, pending_approval
            ),
            provider_used="mock-fallback",
            fallback_used=True,
        )
