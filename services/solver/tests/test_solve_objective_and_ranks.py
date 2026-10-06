"""#413: the job's `objective` breaks ties the soft rules leave open, and a solve returns up to
three ranked solutions, each keeping every hard rule and each different by day.

- `compact`: the whole schedule's span, as `minimise_span` measures it.
- `balanced`: each person's busiest day, as `fair_load` measures it.
- `max_attendance`: nothing of its own. Attendance is weighed above every soft rule under all
  three objectives (#463, `test_solve_optional_participants.py`), and with nobody optional —
  as in every case here — every valid schedule already has full attendance.

The objective weighs a tenth of the lowest declared rule, and it is not a violation: nobody
declared it. `score` is −(the declared penalties + the objective's).
"""

from __future__ import annotations

from datetime import datetime
from itertools import pairwise
from zoneinfo import ZoneInfo

import pytest

from app.solve import solve
from app.validate import parse_instant

TZ = ZoneInfo("Europe/Zagreb")

HORIZON_4H = {
    "start": "2026-09-07T00:00:00.000Z",
    "end": "2026-09-07T04:00:00.000Z",
    "tz": "Europe/Zagreb",
}

FIVE_LOCAL_DAYS = {
    "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
    "end": "2026-09-11T22:00:00.000Z",  # 2026-09-12T00:00 local
    "tz": "Europe/Zagreb",
}


def _succeeded(result: dict) -> list[dict]:
    assert result["status"] == "succeeded", result.get("error")
    return result["solutions"]


def _start(solution: dict, session_id: str) -> datetime:
    return next(
        parse_instant(a["start"]) for a in solution["assignments"] if a["session_id"] == session_id
    )


def _days(solution: dict) -> dict[str, object]:
    return {
        a["session_id"]: parse_instant(a["start"]).astimezone(TZ).date()
        for a in solution["assignments"]
    }


def test_compact_pulls_the_schedule_into_the_shortest_span() -> None:
    # a is fixed at 02:00 and b is someone else's, so nothing but the objective places b.
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "fixed_at": "2026-09-07T02:00:00.000Z",
            },
            {"id": "b", "duration_min": 60, "participants": ["p2"]},
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": []}],
        "objective": "compact",
    }
    best = _succeeded(solve(body))[0]
    assert _start(best, "b") == _start(best, "a")


def test_balanced_spreads_each_persons_sessions_over_days() -> None:
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [{"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "balanced",
    }
    for solution in _succeeded(solve(body)):
        assert len(set(_days(solution).values())) == 3


def test_a_declared_rule_outweighs_the_objective() -> None:
    # balanced wants p1's two sessions on different days; close together, at the lowest
    # weight, still wins. Opening hours stop the two from sitting either side of midnight.
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [{"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(2)],
        "participants": [{"id": "p1", "busy": []}],
        "hard": [
            {
                "type": "opening_hours",
                "params": {"start": "08:00", "end": "18:00"},
                "applies_to": ["p1"],
            }
        ],
        "soft": [{"type": "compactness", "weight": 1}],
        "objective": "balanced",
    }
    best = _succeeded(solve(body))[0]
    assert len(set(_days(best).values())) == 1


def test_the_objective_is_not_reported_as_a_violation() -> None:
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [{"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(2)],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "compact",
    }
    for solution in _succeeded(solve(body)):
        assert solution["explanation"]["violations"] == []


def test_max_attendance_adds_nothing_so_the_score_is_the_declared_penalties() -> None:
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [{"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)],
        "participants": [{"id": "p1", "busy": []}],
        "soft": [{"type": "compactness", "weight": 2}],
        "objective": "max_attendance",
    }
    for solution in _succeeded(solve(body)):
        penalties = sum(v["penalty"] for v in solution["explanation"]["violations"])
        assert solution["score"] == pytest.approx(-penalties)


def test_nothing_given_up_scores_zero() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "max_attendance",
    }
    assert _succeeded(solve(body))[0]["score"] == 0


def test_up_to_three_ranked_solutions_each_different_by_day() -> None:
    # Five one-person sessions over five days: plenty of genuinely different schedules.
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [
            {"id": f"s{i}", "duration_min": 60, "participants": [f"p{i % 2}"]} for i in range(5)
        ],
        "participants": [{"id": "p0", "busy": []}, {"id": "p1", "busy": []}],
        "soft": [{"type": "compactness", "weight": 1}],
        "objective": "balanced",
    }
    solutions = _succeeded(solve(body))
    assert [s["rank"] for s in solutions] == [1, 2, 3]
    scores = [s["score"] for s in solutions]
    assert scores == sorted(scores, reverse=True)

    days = [_days(s) for s in solutions]
    for i, earlier in enumerate(days):
        for later in days[i + 1 :]:
            assert any(earlier[sid] != later[sid] for sid in earlier)  # a fifth of 5 is 1

    for solution in solutions:  # every rank keeps the hard rules: nobody in two places at once
        for pid in ("p0", "p1"):
            own = sorted(
                parse_instant(a["start"])
                for a in solution["assignments"]
                if f"p{int(a['session_id'][1:]) % 2}" == pid
            )
            assert all((b - a).total_seconds() >= 3600 for a, b in pairwise(own))


def test_no_alternative_is_invented_when_none_exists() -> None:
    # Every session is fixed, so no other schedule differs by day.
    body = {
        "horizon": FIVE_LOCAL_DAYS,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "fixed_at": "2026-09-07T08:00:00.000Z",
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p1"],
                "fixed_at": "2026-09-08T08:00:00.000Z",
            },
        ],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "balanced",
    }
    solutions = _succeeded(solve(body))
    assert [s["rank"] for s in solutions] == [1]
