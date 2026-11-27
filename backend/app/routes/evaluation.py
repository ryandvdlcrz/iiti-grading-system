"""
Proxy routes for the external Faculty Evaluation system.

Proxies teacher-scoped requests to EVAL_API_URL using the verified professor
identity from get_current_teacher(), avoiding cross-origin (CORS) issues on the
evaluation backend and preventing clients from spoofing another facultyId.
"""

from concurrent.futures import ThreadPoolExecutor
import json
import urllib.error
import urllib.parse
import urllib.request

from fastapi import APIRouter, Depends, HTTPException, Query

from app.auth.dependencies import CurrentTeacher, get_current_teacher
from app.config import settings
from app.database import get_db
from app.models.grade import Teacher
from app.services import mongo_repo

router = APIRouter(prefix="/evaluation", tags=["evaluation"])

ALLOWED_FORM_TYPES = {"Self Evaluation", "Peer to Peer Evaluation"}


def _resolve_teacher(current_teacher: CurrentTeacher) -> Teacher:
    if not current_teacher.teacher_id:
        raise HTTPException(
            status_code=403,
            detail="Only faculty accounts linked to a professor can open evaluations.",
        )

    if settings.USE_MOCK_DATA:
        from app.services import mock_data

        teacher = mock_data.MOCK_TEACHERS.get(current_teacher.teacher_id)
        if not teacher:
            raise HTTPException(status_code=404, detail="Teacher not found.")
        return teacher

    teacher = mongo_repo.get_teacher_by_id(get_db(), current_teacher.teacher_id)
    if not teacher:
        raise HTTPException(
            status_code=404,
            detail=f"No professor found for id '{current_teacher.teacher_id}'.",
        )
    return teacher


def _fetch_eval_json(path: str, params: dict[str, str], timeout: float = 30.0) -> tuple[int, dict]:
    """Perform a GET request against the Faculty Evaluation API and return (status, json_dict)."""
    base = settings.EVAL_API_URL.rstrip("/")
    query = urllib.parse.urlencode(params)
    url = f"{base}{path}?{query}" if query else f"{base}{path}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(body) if body else {}
        except json.JSONDecodeError:
            data = {}
        return exc.code, data
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not reach the evaluation server. Please try again in a moment.",
        ) from exc
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=502,
            detail="Received an unreadable response from the evaluation server.",
        ) from exc


@router.get("/my-link")
def get_my_evaluation_link(
    form_type: str = Query(..., description="Self Evaluation or Peer to Peer Evaluation"),
    current_teacher: CurrentTeacher = Depends(get_current_teacher),
):
    if form_type not in ALLOWED_FORM_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported evaluation form type.")

    teacher = _resolve_teacher(current_teacher)
    status_code, data = _fetch_eval_json(
        "/links/my-link",
        {
            "formType": form_type,
            "facultyId": teacher.id,
            "facultyName": teacher.full_name,
        },
        timeout=45.0,
    )

    if status_code >= 400 or not data.get("success") or not data.get("token"):
        detail = data.get("message") or "Could not generate evaluation link."
        raise HTTPException(status_code=status_code if status_code >= 400 else 502, detail=detail)

    token = data["token"]
    return {
        "token": token,
        "url": f"{settings.EVAL_FRONTEND_URL}/evaluate/{token}",
    }


@router.get("/status")
def get_my_evaluation_status(
    current_teacher: CurrentTeacher = Depends(get_current_teacher),
):
    teacher = _resolve_teacher(current_teacher)

    def _safe_fetch(path: str, params: dict[str, str]) -> dict | None:
        try:
            status_code, data = _fetch_eval_json(path, params, timeout=15.0)
            if status_code < 400 and data.get("success"):
                return data
        except HTTPException:
            return None
        return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        self_future = pool.submit(
            _safe_fetch,
            "/evaluations/self-status",
            {"facultyId": teacher.id, "facultyName": teacher.full_name},
        )
        peer_future = pool.submit(
            _safe_fetch,
            "/evaluations/peer-status",
            {"evaluatorId": teacher.id, "evaluatedBy": teacher.full_name},
        )
        self_data = self_future.result()
        peer_data = peer_future.result()

    return {
        "available": self_data is not None or peer_data is not None,
        "self": (
            {
                "done": bool(self_data.get("done")),
                "submitted_count": int(self_data.get("submittedCount") or 0),
                "required": int(self_data.get("required") or 1),
            }
            if self_data is not None
            else None
        ),
        "peer": (
            {
                "done": bool(peer_data.get("done")),
                "submitted_count": int(peer_data.get("submittedCount") or 0),
                "required": int(peer_data.get("required") or 2),
            }
            if peer_data is not None
            else None
        ),
    }


@router.get("/notification")
def get_my_evaluation_notification(
    current_teacher: CurrentTeacher = Depends(get_current_teacher),
):
    teacher = _resolve_teacher(current_teacher)
    try:
        status_code, data = _fetch_eval_json(
            "/evaluations/my-faculty-notification",
            {"facultyId": teacher.id, "facultyName": teacher.full_name},
            timeout=15.0,
        )
    except HTTPException:
        return {"should_notify": False, "days_left": None, "pending": [], "message": ""}

    if status_code >= 400 or not data.get("success") or not data.get("shouldNotify"):
        return {"should_notify": False, "days_left": None, "pending": [], "message": ""}

    return {
        "should_notify": True,
        "days_left": data.get("daysLeft"),
        "pending": data.get("pending") or [],
        "message": data.get("message") or "",
    }
