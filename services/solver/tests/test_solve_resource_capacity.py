"""`resource_capacity` (SSD §6.5, contract's `HardConstraintType`) is not enforced by the P0
greedy stub at all — every resource is treated as exclusive regardless of its declared
`capacity`. These tests only pass once the CP-SAT model actually honours it: a resource whose
capacity is exceeded by the combined headcount of sessions sharing it must be infeasible, and
a resource whose capacity comfortably covers that headcount must place them concurrently.
"""

from __future__ import annotations

from app.solve import solve
from app.validate import validate


def _request(hall_capacity: int) -> dict:
    # A horizon exactly as long as one session's duration: the only way both sessions can be
    # placed at all is in that single slot, together — there is no room to stagger them
    # sequentially, so capacity is the only thing that can make this feasible or not.
    return {
        "horizon": {
            "start": "2026-09-07T06:00:00.000Z",
            "end": "2026-09-07T07:00:00.000Z",
            "tz": "Europe/Zagreb",
        },
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 60,
                "participants": ["stu-1", "stu-2"],
                "resource_class": "exam_hall",
            },
            {
                "id": "exam-b",
                "duration_min": 60,
                "participants": ["stu-3"],
                "resource_class": "exam_hall",
            },
        ],
        "participants": [
            {"id": "stu-1", "busy": []},
            {"id": "stu-2", "busy": []},
            {"id": "stu-3", "busy": []},
        ],
        "resources": [{"id": "hall-a", "class": "exam_hall", "capacity": hall_capacity, "busy": []}],
        "hard": [{"type": "resource_capacity"}],
        "objective": "compact",
    }


def test_resource_capacity_is_a_known_hard_constraint() -> None:
    # Once enforced, it must no longer be rejected as unknown at /validate.
    result = validate(_request(hall_capacity=3))
    assert result["feasible"] is True, result["conflicts"]


def test_sessions_fit_concurrently_when_combined_headcount_is_within_capacity() -> None:
    # exam-a (2 students) + exam-b (1 student) = 3, and hall-a seats 3: both may run at once,
    # in the same one-room, one-slot horizon that leaves no other option.
    body = _request(hall_capacity=3)
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    assignments = {a["session_id"]: a for a in result["solutions"][0]["assignments"]}
    assert assignments["exam-a"]["resource_id"] == "hall-a"
    assert assignments["exam-b"]["resource_id"] == "hall-a"
    # Both fit inside the single 6h horizon only if they're allowed to overlap in the hall.
    a_start, a_end = assignments["exam-a"]["start"], assignments["exam-a"]["end"]
    b_start, b_end = assignments["exam-b"]["start"], assignments["exam-b"]["end"]
    overlap = a_start < b_end and b_start < a_end
    assert overlap, "hall-a has spare capacity for both exams at once"


def test_combined_headcount_over_capacity_is_infeasible() -> None:
    # exam-a (2) + exam-b (1) = 3 people, but hall-a seats only 2: they cannot run at the same
    # time, and there is no other slot or hall in this fixture to stagger them into.
    body = _request(hall_capacity=2)
    result = solve(body)
    assert result["status"] == "infeasible"
    assert result["solutions"] == []
