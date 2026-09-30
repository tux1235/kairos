"""#404: a soft rule's `weight` decides the trade-off, whatever unit its magnitude is in.

`compactness` measures minutes and `max_sessions_per_day` measures sessions, so weighting the raw
magnitudes let a minute-scale rule swamp a count-scale one at any weights. Each rule's magnitude
is now scaled against its own worst case before its weight applies.

The scenario: one person, two one-hour sessions, two local days open 08:00-18:00. Keeping both
on one day costs `compactness` 120 min against a day limit of one; splitting them keeps the
limit but spans 16 h at best (17:00 one day to 09:00 the next).
"""

from __future__ import annotations

import pytest

from app.solve import solve

TWO_LOCAL_DAYS = {
    "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
    "end": "2026-09-08T22:00:00.000Z",  # 2026-09-09T00:00 local
    "tz": "Europe/Zagreb",
}


def _request(compactness_weight: float, day_limit_weight: float) -> dict:
    return {
        "horizon": TWO_LOCAL_DAYS,
        "sessions": [
            {"id": "a", "duration_min": 60, "participants": ["p1"]},
            {"id": "b", "duration_min": 60, "participants": ["p1"]},
        ],
        "participants": [{"id": "p1", "busy": []}],
        "hard": [
            {
                "type": "opening_hours",
                "params": {"start": "08:00", "end": "18:00"},
                "applies_to": ["p1"],
            }
        ],
        "soft": [
            {"type": "compactness", "weight": compactness_weight},
            {"type": "max_sessions_per_day", "params": {"max": 1}, "weight": day_limit_weight},
        ],
        "objective": "balanced",
    }


def _magnitude(result: dict, constraint_type: str) -> int:
    violations = result["solutions"][0]["explanation"]["violations"]
    return next(v["magnitude"] for v in violations if v["constraint_type"] == constraint_type)


def test_a_higher_weighted_count_rule_beats_a_lower_weighted_minute_rule() -> None:
    # #364's manual check: the day limit at High (9), close together at Low (1).
    result = solve(_request(compactness_weight=1, day_limit_weight=9))
    assert result["status"] == "succeeded", result.get("error")
    assert _magnitude(result, "max_sessions_per_day") == 0
    assert _magnitude(result, "compactness") == 960


def test_a_higher_weighted_minute_rule_beats_a_lower_weighted_count_rule() -> None:
    # The same two rules with the weights swapped: now keeping them close together wins.
    result = solve(_request(compactness_weight=9, day_limit_weight=1))
    assert result["status"] == "succeeded", result.get("error")
    assert _magnitude(result, "max_sessions_per_day") == 1
    assert _magnitude(result, "compactness") == 120


def test_penalty_is_the_weight_times_the_share_of_the_rules_worst_case() -> None:
    result = solve(_request(compactness_weight=1, day_limit_weight=9))
    violations = {
        v["constraint_type"]: v for v in result["solutions"][0]["explanation"]["violations"]
    }
    # compactness: 960 of a possible 2880 min (the horizon); the day limit: 0 of a possible 1.
    assert violations["compactness"]["penalty"] == pytest.approx(1 * 960 / 2880)
    assert violations["max_sessions_per_day"]["penalty"] == 0
