"""A room's `capacity` is its seats, and "room capacity not exceeded" is a hard rule (SSD §5.2)
on both paths (#426): an exclusive room (no `resource_capacity`) was never compared with the
headcount, so a 71-person exam went into a 60-seat hall without a word. A room that seats fewer
than a session's people is never chosen for it, and a session no room of its kind can seat is
refused before solving, with a reason, rather than placed or left as a bare "infeasible".
"""

from __future__ import annotations

import pytest

from app.solve import solve


def _request(hall_seats: list[int], headcount: int, *, shared: bool) -> dict:
    people = [f"stu-{i}" for i in range(headcount)]
    return {
        "horizon": {
            "start": "2026-09-07T06:00:00.000Z",
            "end": "2026-09-07T10:00:00.000Z",
            "tz": "Europe/Zagreb",
        },
        "sessions": [
            {"id": "exam", "duration_min": 60, "participants": people, "resource_class": "exam_hall"}
        ],
        "participants": [{"id": pid, "busy": []} for pid in people],
        "resources": [
            {"id": f"hall-{i}", "class": "exam_hall", "capacity": seats, "busy": []}
            for i, seats in enumerate(hall_seats)
        ],
        "hard": [{"type": "resource_capacity"}] if shared else [],
        "objective": "compact",
    }


@pytest.mark.parametrize("shared", [False, True], ids=["exclusive", "resource_capacity"])
def test_a_session_goes_to_a_room_that_seats_it(shared: bool) -> None:
    # The small hall is listed first, so a solver ignoring seats is free to pick it.
    result = solve(_request([3, 5], headcount=4, shared=shared))
    assert result["status"] == "succeeded", result.get("error")
    (assignment,) = result["solutions"][0]["assignments"]
    assert assignment["resource_id"] == "hall-1"


@pytest.mark.parametrize("shared", [False, True], ids=["exclusive", "resource_capacity"])
def test_a_session_no_room_seats_is_refused_with_a_reason(shared: bool) -> None:
    result = solve(_request([3, 3], headcount=4, shared=shared))
    assert result["status"] == "infeasible"
    assert result["solutions"] == []
    assert result["error"] == (
        "Session exam has 4 people, but the largest room of class 'exam_hall' seats 3"
    )
