"""`fixed_at` (`Session.fixed_at` in the contract) is a schema field the P0 greedy stub silently
ignores — a session declaring it gets scheduled wherever the greedy scan happens to land it,
not necessarily there. These tests hold the CP-SAT model to actually honouring it.
"""

from __future__ import annotations

from app.solve import solve

HORIZON = {
    "start": "2026-09-07T06:00:00.000Z",
    "end": "2026-09-07T18:00:00.000Z",
    "tz": "Europe/Zagreb",
}


def test_session_is_placed_exactly_at_its_fixed_at() -> None:
    body = {
        "horizon": HORIZON,
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 60,
                "participants": ["stu-1"],
                "fixed_at": "2026-09-07T09:00:00.000Z",
            }
        ],
        "participants": [{"id": "stu-1", "busy": []}],
        "objective": "compact",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")

    assignment = result["solutions"][0]["assignments"][0]
    assert assignment["start"] == "2026-09-07T09:00:00Z"
    assert assignment["end"] == "2026-09-07T10:00:00Z"


def test_fixed_at_conflicting_with_busy_time_is_infeasible() -> None:
    body = {
        "horizon": HORIZON,
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 60,
                "participants": ["stu-1"],
                "fixed_at": "2026-09-07T09:00:00.000Z",
            }
        ],
        "participants": [
            {
                "id": "stu-1",
                "busy": [
                    {"start": "2026-09-07T08:30:00.000Z", "end": "2026-09-07T09:30:00.000Z"}
                ],
            }
        ],
        "objective": "compact",
    }
    result = solve(body)
    assert result["status"] == "infeasible"
    assert result["solutions"] == []


def test_two_sessions_fixed_to_the_same_time_for_one_participant_is_infeasible() -> None:
    body = {
        "horizon": HORIZON,
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 60,
                "participants": ["stu-1"],
                "fixed_at": "2026-09-07T09:00:00.000Z",
            },
            {
                "id": "exam-b",
                "duration_min": 60,
                "participants": ["stu-1"],
                "fixed_at": "2026-09-07T09:00:00.000Z",
            },
        ],
        "participants": [{"id": "stu-1", "busy": []}],
        "objective": "compact",
    }
    result = solve(body)
    assert result["status"] == "infeasible"
    assert result["solutions"] == []
