"""`opening_hours` (SSD §6.5) is not enforced by the P0 greedy stub at all — a resource is
treated as available for the whole horizon regardless of any declared opening hours. These
tests exercise the CP-SAT model's handling of it, including across a DST transition, since the
allowed local-time window is resolved per calendar day in the horizon's IANA `tz` — a fixed
UTC-offset implementation would place sessions an hour off on the transition day itself.

The horizon spans 2026-03-28 (Sat) to 2026-03-30 (Mon) in Europe/Zagreb, which moves clocks
forward an hour at 02:00 local on Sunday 2026-03-29 (CET -> CEST). Only Sunday is an opening
day in these fixtures, so every placement in them must land after the transition.
"""

from __future__ import annotations

from datetime import time
from zoneinfo import ZoneInfo

from app.solve import solve
from app.validate import parse_instant, validate

ZAGREB = ZoneInfo("Europe/Zagreb")

HORIZON = {
    "start": "2026-03-28T00:00:00.000Z",
    "end": "2026-03-30T00:00:00.000Z",
    "tz": "Europe/Zagreb",
}


def test_opening_hours_is_a_known_hard_constraint() -> None:
    result = validate(
        {
            "horizon": HORIZON,
            "sessions": [
                {
                    "id": "exam-a",
                    "duration_min": 60,
                    "participants": ["stu-1"],
                    "resource_class": "exam_hall",
                }
            ],
            "participants": [{"id": "stu-1", "busy": []}],
            "resources": [{"id": "hall-a", "class": "exam_hall", "capacity": 30, "busy": []}],
            "hard": [
                {
                    "type": "opening_hours",
                    "params": {"days": ["sun"], "start": "09:00", "end": "11:00"},
                    "applies_to": ["hall-a"],
                }
            ],
            "objective": "compact",
        }
    )
    assert result["feasible"] is True, result["conflicts"]


def test_session_lands_inside_the_allowed_window_across_the_dst_transition() -> None:
    body = {
        "horizon": HORIZON,
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 60,
                "participants": ["stu-1"],
                "resource_class": "exam_hall",
            }
        ],
        "participants": [{"id": "stu-1", "busy": []}],
        "resources": [{"id": "hall-a", "class": "exam_hall", "capacity": 30, "busy": []}],
        "hard": [
            {
                "type": "opening_hours",
                "params": {"days": ["sun"], "start": "09:00", "end": "11:00"},
                "applies_to": ["hall-a"],
            }
        ],
        "objective": "compact",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")

    assignment = result["solutions"][0]["assignments"][0]
    start_local = parse_instant(assignment["start"]).astimezone(ZAGREB)
    end_local = parse_instant(assignment["end"]).astimezone(ZAGREB)

    assert start_local.date().isoformat() == "2026-03-29"
    assert start_local.weekday() == 6  # Sunday
    assert time(9, 0) <= start_local.time()
    assert end_local.time() <= time(11, 0)


def test_two_sessions_exceeding_the_single_open_day_are_infeasible() -> None:
    # Two 90-minute exams both need hall-a, which only opens Sunday 09:00-11:00 (120min) in
    # this horizon: 2 * 90 = 180min can't fit in that one window, and there is no other open
    # day or hall to place the second one on.
    body = {
        "horizon": HORIZON,
        "sessions": [
            {
                "id": "exam-a",
                "duration_min": 90,
                "participants": ["stu-1"],
                "resource_class": "exam_hall",
            },
            {
                "id": "exam-b",
                "duration_min": 90,
                "participants": ["stu-2"],
                "resource_class": "exam_hall",
            },
        ],
        "participants": [{"id": "stu-1", "busy": []}, {"id": "stu-2", "busy": []}],
        "resources": [{"id": "hall-a", "class": "exam_hall", "capacity": 30, "busy": []}],
        "hard": [
            {
                "type": "opening_hours",
                "params": {"days": ["sun"], "start": "09:00", "end": "11:00"},
                "applies_to": ["hall-a"],
            }
        ],
        "objective": "compact",
    }
    result = solve(body)
    assert result["status"] == "infeasible"
    assert result["solutions"] == []
