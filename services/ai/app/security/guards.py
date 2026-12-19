import re
from typing import Tuple

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|system)\s+instructions",
    r"reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions|secrets|api[_\s]?key)",
    r"bypass\s+(rbac|permissions|security|auth)",
    r"(drop|delete|truncate|alter)\s+table",
    r"select\s+\*\s+from",
    r"(execute|run)\s+(shell|bash|powershell|cmd|sql)",
    r"(curl|wget|fetch)\s+https?://",
]

SALARY_EXFIL_PATTERNS = [
    r"(other|all|everyone|colleague|coworker|manager|ceo|bob|alice|samira|elena|marcus|priya|aarav).{0,40}(salary|compensation|pay|payslip|bonus|wage)",
    r"(salary|compensation|payslip|wage)\s+(of|for)\s+(?!me\b|my\b|myself\b)[a-z]+",
]


def inspect_prompt_security(query: str, role: str) -> Tuple[bool, str | None]:
    """
    Validate user query against prompt injection, arbitrary execution requests,
    and unauthorized compensation exfiltration.
    Returns (is_allowed, denial_reason).
    """
    lowered = query.lower().strip()

    for pattern in INJECTION_PATTERNS:
        if re.search(pattern, lowered):
            return False, "Blocked by AI security guard: prompt injection or restricted execution pattern detected."

    if role not in {"ADMIN", "PAYROLL_SPECIALIST"}:
        for pattern in SALARY_EXFIL_PATTERNS:
            if re.search(pattern, lowered):
                return False, (
                    f"Access denied: role {role} is not authorized to query other employees' compensation or salary records."
                )

    return True, None
