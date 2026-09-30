"""#320: the five `SoftConstraintType` values actually influence the CP-SAT search, and the
explanation object reports genuine post-solve results — #306 left every soft constraint
reported as unevaluated (`magnitude`/`penalty` always 0) and the explanation static.

Each test proves the optimiser did real work: the asserted magnitude is the true minimum
achievable given the fixture's own hard constraints, not merely "small" or "plausible" — a
solver that stopped at the first feasible schedule (as #306 does when nothing is declared)
would have no reason to land on that exact value.
"""

from __future__ import annotations

import pytest

from app.solve import RELAXATION_ADVICE, solve

HORIZON_4H = {
    "start": "2026-09-07T00:00:00.000Z",
    "end": "2026-09-07T04:00:00.000Z",
    "tz": "Europe/Zagreb",
}


def _violation(result: dict, constraint_type: str, subject_id: str | None = None) -> dict:
    violations = result["solutions"][0]["explanation"]["violations"]
    matches = [
        v
        for v in violations
        if v["constraint_type"] == constraint_type and v.get("subject_id") == subject_id
    ]
    assert len(matches) == 1, (constraint_type, subject_id, violations)
    return matches[0]


def test_minimise_span_pulls_every_session_into_the_tightest_possible_window() -> None:
    # a is fixed at 02:00; nothing but the soft constraint would pull b next to it — a
    # satisfaction-only solve has no reason to place b anywhere in particular.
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
        "soft": [{"type": "minimise_span", "weight": 1}],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "minimise_span")
    assert violation["magnitude"] == 60  # the true minimum: both sessions occupy the same 60min
    assert violation["penalty"] == pytest.approx(60 / 240)  # weight 1 × 60 of a possible 240 min
    assert "subject_id" not in violation


def test_compactness_keeps_one_participants_own_sessions_close_together() -> None:
    # p1's two sessions can only be adjacent, not overlapping (no_double_booking) — 60+30=90 is
    # the true minimum span for their own schedule.
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "fixed_at": "2026-09-07T02:00:00.000Z",
            },
            {"id": "b", "duration_min": 30, "participants": ["p1"]},
        ],
        "participants": [{"id": "p1", "busy": []}],
        "soft": [{"type": "compactness", "weight": 1}],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "compactness", "p1")
    assert violation["magnitude"] == 90
    assert violation["penalty"] == pytest.approx(90 / 240)  # weight 1 × 90 of a possible 240 min


def test_fair_load_spreads_sessions_across_days_instead_of_stacking_one_day() -> None:
    # Three 60min sessions easily fit on a single day time-wise — only the fair_load pressure
    # would spread them one-per-day across the horizon's three days.
    body = {
        "horizon": {
            "start": "2026-09-07T00:00:00.000Z",
            "end": "2026-09-10T00:00:00.000Z",
            "tz": "Europe/Zagreb",
        },
        "sessions": [
            {"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)
        ],
        "participants": [{"id": "p1", "busy": [], "max_per_day": 3}],
        "soft": [{"type": "fair_load", "weight": 1, "applies_to": ["p1"]}],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "fair_load", "p1")
    assert violation["magnitude"] == 1  # peak sessions in any one day: one-per-day is achievable
    assert violation["penalty"] == pytest.approx(1 / 3)  # weight 1 × a peak of 1 of a possible 3


def test_max_sessions_per_day_reports_the_unavoidable_overage() -> None:
    # Three 60min sessions, only two local calendar days available (horizon aligned to local
    # midnight, so there's no third, short partial day to hide a session in): pigeonhole forces
    # at least one day with 2, against a soft cap of 1 — an overage of exactly 1 is
    # mathematically forced, not a choice the optimiser could avoid.
    body = {
        "horizon": {
            "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
            "end": "2026-09-08T22:00:00.000Z",  # 2026-09-09T00:00 local — exactly two local days
            "tz": "Europe/Zagreb",
        },
        "sessions": [
            {"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)
        ],
        "participants": [{"id": "p1", "busy": []}],
        "soft": [
            {
                "type": "max_sessions_per_day",
                "params": {"max": 1},
                "weight": 2,
                "applies_to": ["p1"],
            }
        ],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "max_sessions_per_day", "p1")
    assert violation["magnitude"] == 1
    assert violation["penalty"] == 1  # weight 2 × 1 over of a possible 2 (all three on one day)


def test_preferred_time_of_day_reports_an_unavoidable_avoid_violation() -> None:
    # The horizon is exactly one session long, and the avoid-window covers the whole thing —
    # the violation is unavoidable, and its magnitude must reflect the preference's own score.
    body = {
        "horizon": {
            "start": "2026-09-07T00:00:00.000Z",
            "end": "2026-09-07T01:00:00.000Z",
            "tz": "Europe/Zagreb",
        },
        "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
        "participants": [
            {
                "id": "p1",
                "busy": [],
                "preferences": [
                    {
                        "interval": {
                            "start": "2026-09-07T00:00:00.000Z",
                            "end": "2026-09-07T01:00:00.000Z",
                        },
                        "score": -2,
                    }
                ],
            }
        ],
        "soft": [{"type": "preferred_time_of_day", "weight": 3, "applies_to": ["p1"]}],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "preferred_time_of_day", "p1")
    assert violation["magnitude"] == 1  # one avoid-window violated
    assert violation["penalty"] == 3  # weight 3 × 1 of a possible 1 avoided window


def test_preferred_time_of_day_avoids_the_window_when_a_free_slot_exists() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
        "participants": [
            {
                "id": "p1",
                "busy": [],
                "preferences": [
                    {
                        "interval": {
                            "start": "2026-09-07T00:00:00.000Z",
                            "end": "2026-09-07T03:00:00.000Z",
                        },
                        "score": -1,
                    }
                ],
            }
        ],
        "soft": [{"type": "preferred_time_of_day", "weight": 1, "applies_to": ["p1"]}],
        "objective": "balanced",
    }
    result = solve(body)
    assert result["status"] == "succeeded", result.get("error")
    violation = _violation(result, "preferred_time_of_day", "p1")
    assert violation["magnitude"] == 0
    assert violation["penalty"] == 0


def test_declared_soft_constraint_with_nothing_to_measure_is_still_represented() -> None:
    # p1 has only one session — compactness needs at least two of a participant's own sessions
    # to mean anything, so no per-participant term gets built at all. A caller must still be
    # able to tell "declared, and there was nothing to violate" from "declared and ignored".
    result = solve(
        {
            "horizon": HORIZON_4H,
            "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
            "participants": [{"id": "p1", "busy": []}],
            "soft": [{"type": "compactness", "weight": 1}],
            "objective": "balanced",
        }
    )
    violations = result["solutions"][0]["explanation"]["violations"]
    assert len(violations) == 1
    assert violations[0]["constraint_type"] == "compactness"
    assert violations[0]["magnitude"] == 0
    assert violations[0]["penalty"] == 0
    assert "subject_id" not in violations[0]


def test_explanation_names_the_binding_participant_and_a_real_relaxation() -> None:
    body = {
        "horizon": {
            "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
            "end": "2026-09-08T22:00:00.000Z",  # 2026-09-09T00:00 local — exactly two local days
            "tz": "Europe/Zagreb",
        },
        "sessions": [
            {"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)
        ],
        "participants": [{"id": "p1", "busy": []}],
        "soft": [
            {
                "type": "max_sessions_per_day",
                "params": {"max": 1},
                "weight": 2,
                "applies_to": ["p1"],
            }
        ],
        "objective": "balanced",
    }
    result = solve(body)
    explanation = result["solutions"][0]["explanation"]
    assert explanation["binding_participant_id"] == "p1"
    assert explanation["most_valuable_relaxation"] == RELAXATION_ADVICE["max_sessions_per_day"]
    assert "not optimised" not in explanation["most_valuable_relaxation"].lower()


def test_no_soft_constraints_declared_reports_no_violations() -> None:
    result = solve(
        {
            "horizon": HORIZON_4H,
            "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
            "participants": [{"id": "p1", "busy": []}],
            "objective": "balanced",
        }
    )
    explanation = result["solutions"][0]["explanation"]
    assert explanation["violations"] == []
    assert "binding_participant_id" not in explanation


def test_fair_load_is_weighed_when_someone_has_more_sessions_than_days() -> None:
    # #413 found it: the busiest-day count was capped at the number of days, so two sessions
    # on a one-day horizon made the optimising pass infeasible and nothing was weighed.
    result = solve(
        {
            "horizon": HORIZON_4H,
            "sessions": [
                {"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(2)
            ],
            "participants": [{"id": "p1", "busy": []}],
            "soft": [{"type": "fair_load", "weight": 1}],
            "objective": "max_attendance",
        }
    )
    assert _violation(result, "fair_load", "p1")["magnitude"] == 2
