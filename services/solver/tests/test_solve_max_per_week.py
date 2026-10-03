"""#446: `Participant.max_per_week`, a hard limit on how many of a person's sessions start in one
calendar week (Croatian schools: four written exams a week, Pravilnik o vrednovanju, čl. 8.).

A week runs Monday 00:00 to Sunday 24:00 in the horizon's zone, so its edges follow DST, and a
week the horizon only partly covers still counts as one.
"""

from __future__ import annotations

from collections import Counter
from zoneinfo import ZoneInfo

from app.solve import solve
from app.validate import parse_instant, validate

TZ = ZoneInfo("Europe/Zagreb")

TWO_WEEKS = {
    "start": "2026-09-06T22:00:00.000Z",  # Mon 2026-09-07 00:00 in Europe/Zagreb (CEST)
    "end": "2026-09-20T22:00:00.000Z",  # Mon 2026-09-21 00:00 local
    "tz": "Europe/Zagreb",
}


def _request(horizon: dict, sessions: list[dict], max_per_week: int) -> dict:
    return {
        "horizon": horizon,
        "sessions": [
            {"id": sid, "duration_min": 60, "participants": ["p1"], **extra}
            for sid, extra in sessions
        ],
        "participants": [{"id": "p1", "busy": [], "max_per_week": max_per_week}],
        "hard": [],
        "soft": [],
        "objective": "max_attendance",
    }


def _weeks(solution: dict) -> Counter:
    return Counter(
        parse_instant(a["start"]).astimezone(TZ).isocalendar()[:2] for a in solution["assignments"]
    )


def test_a_limit_that_can_be_kept_is_kept_in_every_rank() -> None:
    result = solve(_request(TWO_WEEKS, [("a", {}), ("b", {}), ("c", {}), ("d", {})], 2))
    assert result["status"] == "succeeded", result.get("error")
    for solution in result["solutions"]:
        assert max(_weeks(solution).values()) <= 2, solution["rank"]


def test_a_limit_no_schedule_can_keep_is_infeasible() -> None:
    # Three sessions held to the first week by their windows, at most two a week. /validate
    # can't see it (3 sessions fit 2 × 2 weeks), so the model must.
    first_week = {
        "window": {"start": "2026-09-07T06:00:00.000Z", "end": "2026-09-11T16:00:00.000Z"}
    }
    request = _request(TWO_WEEKS, [("a", first_week), ("b", first_week), ("c", first_week)], 2)
    assert validate(request)["feasible"] is True
    assert solve(request)["status"] == "infeasible"


def test_a_week_the_horizon_cuts_still_counts_as_a_week() -> None:
    # Thursday to the next Wednesday: the end of one week and the start of the next. One a
    # week fits two sessions only if one lands Thu–Sun and the other Mon–Wed.
    thursday_to_wednesday = {
        "start": "2026-09-09T22:00:00.000Z",  # Thu 2026-09-10 00:00 local
        "end": "2026-09-16T22:00:00.000Z",  # Thu 2026-09-17 00:00 local
        "tz": "Europe/Zagreb",
    }
    result = solve(_request(thursday_to_wednesday, [("a", {}), ("b", {})], 1))
    assert result["status"] == "succeeded", result.get("error")
    for solution in result["solutions"]:
        assert sorted(_weeks(solution).values()) == [1, 1], solution["rank"]


# Europe/Zagreb leaves summer time on Sun 2026-10-25 (03:00 CEST -> 02:00 CET), so the week of
# Oct 19 is an hour longer than 7 × 24 h. Sunday 23:30 CET (22:30Z) is still that week; a week
# counted as 10080 minutes from Monday would already have ended at 23:00 local.
DST_FORTNIGHT = {
    "start": "2026-10-18T22:00:00.000Z",  # Mon 2026-10-19 00:00 CEST
    "end": "2026-11-01T23:00:00.000Z",  # Mon 2026-11-02 00:00 CET
    "tz": "Europe/Zagreb",
}
SUNDAY_LATE = {"fixed_at": "2026-10-25T22:30:00.000Z"}  # Sun 23:30 CET


def test_a_week_across_the_dst_change_ends_at_local_sunday_midnight() -> None:
    monday = {"fixed_at": "2026-10-19T08:00:00.000Z"}  # Mon 10:00 CEST, the same week
    request = _request(DST_FORTNIGHT, [("late", SUNDAY_LATE), ("early", monday)], 1)
    assert validate(request)["feasible"] is True
    assert solve(request)["status"] == "infeasible"


def test_the_monday_after_the_dst_change_is_the_next_week() -> None:
    tuesday = {"fixed_at": "2026-10-27T09:00:00.000Z"}  # Tue 10:00 CET, the next week
    result = solve(_request(DST_FORTNIGHT, [("late", SUNDAY_LATE), ("next", tuesday)], 1))
    assert result["status"] == "succeeded", result.get("error")


def test_omitted_means_no_limit() -> None:
    request = _request(TWO_WEEKS, [("a", {}), ("b", {}), ("c", {})], 0)
    del request["participants"][0]["max_per_week"]
    assert solve(request)["status"] == "succeeded"


def test_validate_refuses_more_sessions_than_the_weeks_allow() -> None:
    # 5 sessions, at most 2 a week, over 2 weeks: provably impossible before solving.
    sessions = [(sid, {}) for sid in "abcde"]
    result = validate(_request(TWO_WEEKS, sessions, 2))
    assert result["feasible"] is False
    assert [(c["code"], c.get("subject_id")) for c in result["conflicts"]] == [
        ("participant_over_limit", "p1")
    ]


def test_validate_refuses_a_limit_of_zero_for_someone_with_a_session() -> None:
    result = validate(_request(TWO_WEEKS, [("a", {})], 0))
    assert [c["code"] for c in result["conflicts"]] == ["participant_over_limit"]


def test_validate_counts_a_cut_week_as_a_whole_one() -> None:
    # Thursday to Wednesday touches two weeks, so two sessions at one a week can fit.
    horizon = {
        "start": "2026-09-09T22:00:00.000Z",
        "end": "2026-09-16T22:00:00.000Z",
        "tz": "Europe/Zagreb",
    }
    assert validate(_request(horizon, [("a", {}), ("b", {})], 1))["feasible"] is True
