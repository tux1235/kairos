"""#463, optional attendance and the max-attendance objective (SSD §10 P5, D-1).

A session's `optional_participants` are people invited who need not come. The solver decides
per session and reports whoever it left out on that session's `Assignment.absent`.

The rules these tests pin down:

- Everybody comes whenever any schedule has everybody — attendance is weighed above every
  declared preference (`ABSENCE_PRECEDENCE`), so it is never traded for a tidier shape.
- When a *hard* rule makes that impossible, somebody is left out and the job still succeeds,
  where the same person as a required participant would have made it infeasible.
- An absent person's time rules stop applying for that session: no double booking, the minimum
  gap, `max_per_day` and `max_per_week` all read who is actually there.
- They still count toward the session's headcount, so a room must seat everyone invited.
- `/validate` refuses an unknown invitee, and anyone listed as both required and optional.
"""

from __future__ import annotations

from zoneinfo import ZoneInfo

from app.contract import validator_for
from app.solve import ABSENCE_ADVICE, solve
from app.validate import parse_instant, validate

TZ = ZoneInfo("Europe/Zagreb")

HORIZON_4H = {
    "start": "2026-09-07T00:00:00.000Z",
    "end": "2026-09-07T04:00:00.000Z",
    "tz": "Europe/Zagreb",
}

ONE_LOCAL_DAY = {
    "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
    "end": "2026-09-07T22:00:00.000Z",  # 2026-09-08T00:00 local
    "tz": "Europe/Zagreb",
}


def _succeeded(result: dict) -> list[dict]:
    assert result["status"] == "succeeded", result.get("error")
    return result["solutions"]


def _absent(solution: dict) -> dict[str, list[str]]:
    """Session id → who was left out, for the sessions that left anyone out."""
    return {a["session_id"]: a["absent"] for a in solution["assignments"] if "absent" in a}


def _start(solution: dict, session_id: str) -> str:
    return next(a["start"] for a in solution["assignments"] if a["session_id"] == session_id)


def test_everyone_invited_comes_when_a_schedule_with_everybody_exists() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
            }
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": []}],
        "objective": "max_attendance",
    }
    for solution in _succeeded(solve(body)):
        assert _absent(solution) == {}


def test_an_invitee_with_no_free_time_is_left_out_instead_of_refusing_the_job() -> None:
    # As a required participant this is `participant_fully_busy` and the job never runs.
    busy_all_horizon = [{"start": HORIZON_4H["start"], "end": HORIZON_4H["end"]}]
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
            }
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": busy_all_horizon}],
        "objective": "max_attendance",
    }
    assert validate(body)["feasible"] is True
    for solution in _succeeded(solve(body)):
        assert _absent(solution) == {"a": ["p2"]}


def test_someone_invited_to_two_sessions_at_once_misses_exactly_one() -> None:
    at_one = "2026-09-07T01:00:00.000Z"
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p2"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": []},
            {"id": "p3", "busy": []},
        ],
        "objective": "max_attendance",
    }
    for solution in _succeeded(solve(body)):
        absent = _absent(solution)
        assert list(absent.values()) == [["p3"]], absent
        assert set(absent) <= {"a", "b"}


def test_absences_cost_the_schedule_and_show_in_the_advice() -> None:
    at_one = "2026-09-07T01:00:00.000Z"
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p2"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": []},
            {"id": "p3", "busy": []},
        ],
        "objective": "max_attendance",
    }
    best = _succeeded(solve(body))[0]
    assert best["score"] < 0
    assert best["explanation"]["most_valuable_relaxation"] == ABSENCE_ADVICE
    # Attendance is nobody's declared soft rule, so it is never reported as a violation —
    # `Violation.constraint_type` is the contract's closed soft-constraint enum.
    assert best["explanation"]["violations"] == []


def test_nobody_is_traded_away_to_satisfy_a_declared_preference() -> None:
    # minimise_span wants b beside a at 01:00, which is the one hour p3 is busy. Keeping p3
    # costs the whole span; the schedule pays it.
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "fixed_at": "2026-09-07T01:00:00.000Z",
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p2"],
                "optional_participants": ["p3"],
            },
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": []},
            {
                "id": "p3",
                "busy": [
                    {"start": "2026-09-07T01:00:00.000Z", "end": "2026-09-07T02:00:00.000Z"}
                ],
            },
        ],
        "soft": [{"type": "minimise_span", "weight": 5}],
        "objective": "compact",
    }
    best = _succeeded(solve(body))[0]
    assert _absent(best) == {}
    assert _start(best, "b") != _start(best, "a")


def test_a_daily_limit_counts_only_the_sessions_someone_actually_attends() -> None:
    body = {
        "horizon": ONE_LOCAL_DAY,
        "sessions": [
            {"id": "a", "duration_min": 60, "participants": ["p2"]},
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
            },
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": [], "max_per_day": 1}],
        "objective": "max_attendance",
    }
    # One local day, so p2's two sessions cannot land on different ones: b loses them, and
    # the job succeeds rather than being refused for a limit an invitee need not break.
    for solution in _succeeded(solve(body)):
        assert _absent(solution) == {"b": ["p2"]}


def test_a_weekly_limit_counts_only_the_sessions_someone_actually_attends() -> None:
    body = {
        "horizon": ONE_LOCAL_DAY,
        "sessions": [
            {"id": "a", "duration_min": 60, "participants": ["p2"]},
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
            },
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": [], "max_per_week": 1}],
        "objective": "max_attendance",
    }
    assert validate(body)["feasible"] is True  # p2 is required for one session only
    for solution in _succeeded(solve(body)):
        assert _absent(solution) == {"b": ["p2"]}


def test_the_minimum_gap_is_enforced_for_an_invitee_only_while_they_attend() -> None:
    # a ends exactly when b starts, and p2 is required at b. A 60-minute gap therefore cannot
    # hold with p2 at both, and a is the one they were only invited to.
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
                "fixed_at": "2026-09-07T00:00:00.000Z",
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p2"],
                "fixed_at": "2026-09-07T01:00:00.000Z",
            },
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": []}],
        "hard": [{"type": "min_gap_between_sessions", "params": {"min_gap_min": 60}}],
        "objective": "max_attendance",
    }
    for solution in _succeeded(solve(body)):
        assert _absent(solution) == {"a": ["p2"]}


def test_a_room_must_seat_everyone_invited_not_only_those_required() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1", "p2"],
                "optional_participants": ["p3"],
                "resource_class": "room",
            }
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": []},
            {"id": "p3", "busy": []},
        ],
        "resources": [{"id": "r1", "class": "room", "capacity": 2}],
        "objective": "max_attendance",
    }
    result = solve(body)
    assert result["status"] == "infeasible"
    assert "3 people" in result["error"]
    assert "seats 2" in result["error"]


def test_an_assignment_with_an_absence_matches_the_contract() -> None:
    at_one = "2026-09-07T01:00:00.000Z"
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
            {
                "id": "b",
                "duration_min": 60,
                "participants": ["p2"],
                "optional_participants": ["p3"],
                "fixed_at": at_one,
            },
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": []},
            {"id": "p3", "busy": []},
        ],
        "objective": "max_attendance",
    }
    result = solve(body)
    errors = list(validator_for("SolveResult").iter_errors(result))
    assert not errors, [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in errors]
    assert any("absent" in a for a in _succeeded(result)[0]["assignments"])


def test_a_session_still_runs_inside_its_window_with_someone_left_out() -> None:
    # The absence relaxes p2's time, nothing else: a keeps every hard rule of its own.
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2"],
                "window": {
                    "start": "2026-09-07T02:00:00.000Z",
                    "end": "2026-09-07T03:00:00.000Z",
                },
            }
        ],
        "participants": [
            {"id": "p1", "busy": []},
            {"id": "p2", "busy": [{"start": HORIZON_4H["start"], "end": HORIZON_4H["end"]}]},
        ],
        "objective": "max_attendance",
    }
    best = _succeeded(solve(body))[0]
    assert _absent(best) == {"a": ["p2"]}
    assert parse_instant(_start(best, "a")) == parse_instant("2026-09-07T02:00:00.000Z")


def test_validate_rejects_an_unknown_invitee() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["ghost"],
            }
        ],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "max_attendance",
    }
    verdict = validate(body)
    assert verdict["feasible"] is False
    assert [c["code"] for c in verdict["conflicts"]] == ["unknown_participant"]
    assert verdict["conflicts"][0]["subject_id"] == "ghost"


def test_validate_rejects_someone_both_required_and_optional() -> None:
    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p1"],
            }
        ],
        "participants": [{"id": "p1", "busy": []}],
        "objective": "max_attendance",
    }
    verdict = validate(body)
    assert verdict["feasible"] is False
    assert [c["code"] for c in verdict["conflicts"]] == ["schema_invalid"]


def test_the_schema_rejects_a_repeated_invitee() -> None:
    from app.contract import schema_errors

    body = {
        "horizon": HORIZON_4H,
        "sessions": [
            {
                "id": "a",
                "duration_min": 60,
                "participants": ["p1"],
                "optional_participants": ["p2", "p2"],
            }
        ],
        "participants": [{"id": "p1", "busy": []}, {"id": "p2", "busy": []}],
        "objective": "max_attendance",
    }
    assert schema_errors(body)
