from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.auth.dependencies import CurrentTeacher
from app.config import settings
from app.routes.evaluation import (
    get_my_evaluation_link,
    get_my_evaluation_notification,
    get_my_evaluation_status,
)


@pytest.fixture
def teacher(monkeypatch):
    monkeypatch.setattr(settings, "USE_MOCK_DATA", True)
    monkeypatch.setattr(settings, "EVAL_API_URL", "https://eval.example.com/api")
    monkeypatch.setattr(settings, "EVAL_FRONTEND_URL", "https://eval.example.com")
    return CurrentTeacher(teacher_id="t1", role="Teacher")


def test_get_my_evaluation_link_returns_url(teacher):
    with patch("app.routes.evaluation._fetch_eval_json", return_value=(200, {"success": True, "token": "abc123"})) as mock_fetch:
        result = get_my_evaluation_link(form_type="Self Evaluation", current_teacher=teacher)

    assert result == {
        "token": "abc123",
        "url": "https://eval.example.com/evaluate/abc123",
    }
    mock_fetch.assert_called_once_with(
        "/links/my-link",
        {
            "formType": "Self Evaluation",
            "facultyId": "t1",
            "facultyName": "Ms. Jamie Chico",
        },
        timeout=45.0,
    )


def test_get_my_evaluation_link_rejects_invalid_form_type(teacher):
    with pytest.raises(HTTPException) as exc:
        get_my_evaluation_link(form_type="Student Evaluation", current_teacher=teacher)
    assert exc.value.status_code == 400


def test_get_my_evaluation_link_forwards_upstream_disabled_message(teacher):
    with patch(
        "app.routes.evaluation._fetch_eval_json",
        return_value=(403, {"success": False, "disabled": True, "message": "Self Evaluation is currently closed by the admin."}),
    ):
        with pytest.raises(HTTPException) as exc:
            get_my_evaluation_link(form_type="Self Evaluation", current_teacher=teacher)

    assert exc.value.status_code == 403
    assert exc.value.detail == "Self Evaluation is currently closed by the admin."


def test_get_evaluation_status_combines_self_and_peer(teacher):
    def fake_fetch(path, params, timeout=15.0):
        if path == "/evaluations/self-status":
            return 200, {"success": True, "done": True, "submittedCount": 1, "required": 1}
        return 200, {"success": True, "done": False, "submittedCount": 1, "required": 2}

    with patch("app.routes.evaluation._fetch_eval_json", side_effect=fake_fetch):
        result = get_my_evaluation_status(current_teacher=teacher)

    assert result == {
        "available": True,
        "self": {"done": True, "submitted_count": 1, "required": 1},
        "peer": {"done": False, "submitted_count": 1, "required": 2},
    }


def test_get_evaluation_status_handles_unreachable_upstream(teacher):
    with patch("app.routes.evaluation._fetch_eval_json", side_effect=HTTPException(status_code=502, detail="down")):
        result = get_my_evaluation_status(current_teacher=teacher)

    assert result == {"available": False, "self": None, "peer": None}


def test_get_evaluation_notification_returns_reminder(teacher):
    with patch(
        "app.routes.evaluation._fetch_eval_json",
        return_value=(200, {
            "success": True,
            "shouldNotify": True,
            "daysLeft": 2,
            "pending": ["Self Evaluation"],
            "message": "You have 2 days left to complete your Self Evaluation.",
        }),
    ):
        result = get_my_evaluation_notification(current_teacher=teacher)

    assert result == {
        "should_notify": True,
        "days_left": 2,
        "pending": ["Self Evaluation"],
        "message": "You have 2 days left to complete your Self Evaluation.",
    }
