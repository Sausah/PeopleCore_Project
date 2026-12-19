import hashlib
import math
import os
from typing import Any, Dict, List, Optional
import psycopg

ROLE_RANK = {
    "EMPLOYEE": 1,
    "MANAGER": 2,
    "PAYROLL_SPECIALIST": 3,
    "HR_OFFICER": 4,
    "ADMIN": 5,
}

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://peoplecore:peoplecore_dev_password_change_me@localhost:5432/peoplecore_db",
)


def _clean_db_url(url: str) -> str:
    return url.split("?")[0]


def deterministic_embedding_384(text: str) -> str:
    vec: List[float] = []
    lowered = text.lower()
    for i in range(384):
        digest = hashlib.sha256(f"{i}:{lowered}".encode("utf-8")).digest()
        val = (int.from_bytes(digest[:2], "big") / 65535.0) * 2.0 - 1.0
        vec.append(round(val, 6))
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    normalized = [round(v / norm, 6) for v in vec]
    return "[" + ",".join(str(v) for v in normalized) + "]"


def allowed_roles_for(role: str) -> List[str]:
    rank = ROLE_RANK.get(role, 1)
    return [r for r, r_rank in ROLE_RANK.items() if r_rank <= rank]


def retrieve_authorized_chunks(
    query: str,
    role: str,
    employee_id: Optional[str],
    department_id: Optional[str],
    limit: int = 3,
    db_url: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Perform role-aware and owner/department-scoped pgvector retrieval.
    Authorization filters are enforced in SQL BEFORE similarity ranking.
    """
    allowed_roles = allowed_roles_for(role)
    q_vec = deterministic_embedding_384(query)
    conn_str = _clean_db_url(db_url or DATABASE_URL)

    with psycopg.connect(conn_str, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            try:
                cur.execute(
                    """
                    SELECT
                        de."documentId",
                        ed.title,
                        de."chunkIndex",
                        de.content,
                        de."minRole"::text,
                        1 - (de.embedding <=> %s::vector) AS similarity
                    FROM "DocumentEmbedding" de
                    JOIN "EmployeeDocument" ed ON ed.id = de."documentId"
                    WHERE de."minRole"::text = ANY(%s)
                      AND (
                        de."ownerEmployeeId" IS NULL
                        OR de."ownerEmployeeId" = %s
                        OR %s IN ('ADMIN', 'HR_OFFICER')
                      )
                      AND (
                        de."departmentId" IS NULL
                        OR de."departmentId" = %s
                        OR %s IN ('ADMIN', 'HR_OFFICER')
                      )
                      AND de.embedding IS NOT NULL
                    ORDER BY de.embedding <=> %s::vector ASC
                    LIMIT %s
                    """,
                    (
                        q_vec,
                        allowed_roles,
                        employee_id or "",
                        role,
                        department_id or "",
                        role,
                        q_vec,
                        limit,
                    ),
                )
                rows = cur.fetchall()
            except Exception:
                conn.rollback()
                stop_words = {"what", "when", "where", "which", "who", "how", "the", "and", "for", "our", "your", "are", "you", "can", "about", "with", "from"}
                words = [
                    "".join(ch for ch in w if ch.isalnum())
                    for w in query.lower().split()
                ]
                keywords = [w for w in words if len(w) > 2 and w not in stop_words][:3]
                p0 = f"%{keywords[0]}%" if len(keywords) > 0 else "%"
                p1 = f"%{keywords[1]}%" if len(keywords) > 1 else p0
                p2 = f"%{keywords[2]}%" if len(keywords) > 2 else p0
                cur.execute(
                    """
                    SELECT
                        de."documentId",
                        ed.title,
                        de."chunkIndex",
                        de.content,
                        de."minRole"::text,
                        (
                            (CASE WHEN LOWER(ed.title || ' ' || de.content) LIKE %s THEN 0.30 ELSE 0.0 END) +
                            (CASE WHEN LOWER(ed.title || ' ' || de.content) LIKE %s THEN 0.30 ELSE 0.0 END) +
                            (CASE WHEN LOWER(ed.title || ' ' || de.content) LIKE %s THEN 0.30 ELSE 0.0 END) +
                            0.10
                        ) AS similarity
                    FROM "DocumentEmbedding" de
                    JOIN "EmployeeDocument" ed ON ed.id = de."documentId"
                    WHERE de."minRole"::text = ANY(%s)
                      AND (
                        de."ownerEmployeeId" IS NULL
                        OR de."ownerEmployeeId" = %s
                        OR %s IN ('ADMIN', 'HR_OFFICER')
                      )
                      AND (
                        de."departmentId" IS NULL
                        OR de."departmentId" = %s
                        OR %s IN ('ADMIN', 'HR_OFFICER')
                      )
                    ORDER BY similarity DESC, de."createdAt" DESC
                    LIMIT %s
                    """,
                    (
                        p0,
                        p1,
                        p2,
                        allowed_roles,
                        employee_id or "",
                        role,
                        department_id or "",
                        role,
                        limit,
                    ),
                )
                rows = cur.fetchall()

    return [
        {
            "docId": row[0],
            "title": row[1],
            "chunkIndex": row[2],
            "citation": f"[{row[0]}:{row[2]}]",
            "content": row[3],
            "minRole": row[4],
            "similarity": round(float(row[5]), 4),
        }
        for row in rows
    ]
