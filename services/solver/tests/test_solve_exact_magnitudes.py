"""#437: every reported violation's `magnitude` is what the solution's own assignments give.

`compactness`, `minimise_span`, `fair_load`'s busiest day and `max_sessions_per_day`'s overage
were bounded on one side only, with the objective left to pull them tight. A solve that stopped
on its time limit could report a span longer than the schedule's (job `0cb3a9f9…`: p6's 16920
min where the assignments give 15480), and the client shows the violations as sent.

The job here is #364's on the school fixture: Mon–Fri 08:00–18:00, a 60 min gap, close together
Low, at most 1 a day High, busiest day Medium. Each rank's magnitudes are recounted from its
assignments.

Whether a bound is left loose depends on where the time limit falls, so the recount alone can
pass on a fast machine. The first test doesn't: with every session pinned, each magnitude must
have exactly one value, the same whether the solver pushes it up or down.
"""

from __future__ import annotations

import json
from collections import Counter
from zoneinfo import ZoneInfo

import pytest
from ortools.sat.python import cp_model

from app.contract import REPO_ROOT
from app.solve import _add_soft_terms, _build_model, _new_solver, solve
from app.validate import parse_instant

FIXTURE = REPO_ROOT / "services" / "solver" / "benchmarks" / "fixtures" / "school-200-students.json"

PINNED = {
    "horizon": {
        "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
        "end": "2026-09-08T22:00:00.000Z",  # 2026-09-09T00:00 local
        "tz": "Europe/Zagreb",
    },
    "sessions": [
        {
            "id": "a",
            "duration_min": 60,
            "participants": ["p1", "p2"],
            "fixed_at": "2026-09-07T07:00:00.000Z",
        },
        {
            "id": "b",
            "duration_min": 60,
            "participants": ["p1"],
            "fixed_at": "2026-09-07T10:00:00.000Z",
        },
        {
            "id": "c",
            "duration_min": 90,
            "participants": ["p1", "p2"],
            "fixed_at": "2026-09-08T08:00:00.000Z",
        },
    ],
    "participants": [
        {
            "id": "p1",
            "busy": [],
            "preferences": [
                {
                    "interval": {
                        "start": "2026-09-07T09:30:00.000Z",
                        "end": "2026-09-07T10:30:00.000Z",
                    },
                    "score": -1,
                }
            ],
        },
        {"id": "p2", "busy": []},
    ],
    "hard": [],
    "soft": [
        {"type": "compactness", "weight": 1},
        {"type": "minimise_span", "weight": 1},
        {"type": "fair_load", "weight": 1},
        {"type": "max_sessions_per_day", "params": {"max": 1}, "weight": 1},
        {"type": "preferred_time_of_day", "weight": 1},
    ],
    "objective": "max_attendance",
}


def _magnitudes(direction: str) -> dict[tuple[str, str | None], int]:
    ctx = _build_model(PINNED)
    _add_soft_terms(ctx, PINNED)
    total = sum(term.magnitude_var for term in ctx.soft_terms)
    ctx.model.Maximize(total) if direction == "up" else ctx.model.Minimize(total)
    solver = _new_solver(10, stop_after_first_solution=False)
    assert solver.Solve(ctx.model) == cp_model.OPTIMAL
    return {
        (term.constraint_type, term.subject_id): solver.Value(term.magnitude_var)
        for term in ctx.soft_terms
    }


def test_a_pinned_schedule_leaves_each_magnitude_one_value() -> None:
    assert (
        _magnitudes("up")
        == _magnitudes("down")
        == {
            ("compactness", "p1"): 26 * 60 + 30,  # 09:00 on the 7th to 11:30 on the 8th
            ("compactness", "p2"): 26 * 60 + 30,
            ("minimise_span", None): 26 * 60 + 30,
            ("fair_load", "p1"): 2,
            ("fair_load", "p2"): 1,
            ("max_sessions_per_day", "p1"): 1,
            ("max_sessions_per_day", "p2"): 0,
            ("preferred_time_of_day", "p1"): 1,  # b, 12:00–13:00 local, meets 11:30–12:30
        }
    )


@pytest.fixture(scope="module")
def school_job() -> tuple[dict, dict]:
    with FIXTURE.open(encoding="utf-8") as handle:
        request = json.load(handle)
    # The app sends no hard day limit; "at most 1 a day" is the soft rule below.
    request["participants"] = [{"id": p["id"], "busy": []} for p in request["participants"]]
    request["hard"] = [
        {"type": "no_double_booking"},
        {"type": "min_gap_between_sessions", "params": {"min_gap_min": 60}},
        {
            "type": "opening_hours",
            "params": {
                "days": ["mon", "tue", "wed", "thu", "fri"],
                "start": "08:00",
                "end": "18:00",
            },
        },
    ]
    request["soft"] = [
        {"type": "compactness", "weight": 1},
        {"type": "max_sessions_per_day", "params": {"max": 1}, "weight": 9},
        {"type": "fair_load", "weight": 3},
    ]
    result = solve(request)
    assert result["status"] == "succeeded", result.get("error")
    return request, result


def _recount(request: dict, solution: dict) -> dict[tuple[str, str], int]:
    """Each (constraint type, person)'s magnitude, from the assignments alone."""
    tz = ZoneInfo(request["horizon"]["tz"])
    by_session = {a["session_id"]: a for a in solution["assignments"]}
    expected: dict[tuple[str, str], int] = {}
    for participant in request["participants"]:
        pid = participant["id"]
        own = [by_session[s["id"]] for s in request["sessions"] if pid in s["participants"]]
        if not own:
            continue
        starts = [parse_instant(a["start"]) for a in own]
        ends = [parse_instant(a["end"]) for a in own]
        per_day = Counter(start.astimezone(tz).date() for start in starts)
        if len(own) >= 2:
            expected[("compactness", pid)] = int((max(ends) - min(starts)).total_seconds() // 60)
        expected[("max_sessions_per_day", pid)] = sum(max(0, n - 1) for n in per_day.values())
        expected[("fair_load", pid)] = max(per_day.values())
    return expected


def test_every_ranks_magnitudes_match_its_assignments(school_job: tuple[dict, dict]) -> None:
    request, result = school_job
    # Every rank found is recounted. How many alternatives fit in their time limit depends on the
    # machine (#639); that they're found at all is test_solve_objective_and_ranks.py's.
    assert result["solutions"]
    for solution in result["solutions"]:
        expected = _recount(request, solution)
        reported = {
            (v["constraint_type"], v["subject_id"]): v["magnitude"]
            for v in solution["explanation"]["violations"]
        }
        assert reported.keys() == expected.keys()
        mismatched = {
            key: (reported[key], expected[key])
            for key in expected
            if reported[key] != expected[key]
        }
        assert not mismatched, f"rank {solution['rank']}: (said, real) {mismatched}"
