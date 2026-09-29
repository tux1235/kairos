"""POST /validate must fail loudly on anything the solver cannot express (SSD §6.5)."""

from __future__ import annotations

import copy

import pytest

from app.validate import validate

from .test_contract import load_fixture


@pytest.fixture()
def request_body() -> dict:
    return copy.deepcopy(load_fixture("solve-request.valid.json"))


def codes(result: dict) -> set[str]:
    return {conflict["code"] for conflict in result["conflicts"]}


def test_valid_fixture_is_feasible(request_body: dict) -> None:
    result = validate(request_body)
    assert result["feasible"] is True, result["conflicts"]
    assert result["conflicts"] == []


def test_unknown_constraint_is_reported_as_such_not_as_a_generic_schema_error() -> None:
    result = validate(load_fixture("solve-request.unknown-constraint.json"))
    assert result["feasible"] is False
    assert "unknown_constraint" in codes(result)


def test_session_longer_than_the_horizon(request_body: dict) -> None:
    request_body["sessions"][0]["duration_min"] = 60 * 24 * 30
    result = validate(request_body)
    assert result["feasible"] is False
    assert "session_outside_horizon" in codes(result)


def test_session_window_shorter_than_the_session(request_body: dict) -> None:
    request_body["sessions"][0]["window"] = {
        "start": "2026-09-08T08:00:00.000Z",
        "end": "2026-09-08T09:00:00.000Z",  # 60min window for a 120min exam
    }
    result = validate(request_body)
    assert result["feasible"] is False
    assert "session_window_too_short" in codes(result)


def test_window_outside_the_horizon(request_body: dict) -> None:
    request_body["sessions"][0]["window"] = {
        "start": "2026-12-01T08:00:00.000Z",
        "end": "2026-12-01T14:00:00.000Z",
    }
    result = validate(request_body)
    assert "session_outside_horizon" in codes(result)


def test_fixed_at_outside_the_horizon(request_body: dict) -> None:
    request_body["sessions"][0]["fixed_at"] = "2026-12-01T08:00:00.000Z"
    result = validate(request_body)
    assert result["feasible"] is False
    assert "session_outside_horizon" in codes(result)


def test_fixed_at_outside_its_own_window(request_body: dict) -> None:
    request_body["sessions"][0]["window"] = {
        "start": "2026-09-08T08:00:00.000Z",
        "end": "2026-09-08T14:00:00.000Z",
    }
    request_body["sessions"][0]["fixed_at"] = "2026-09-09T08:00:00.000Z"  # outside that window
    result = validate(request_body)
    assert result["feasible"] is False
    assert "session_outside_horizon" in codes(result)


def test_session_referencing_an_unknown_participant(request_body: dict) -> None:
    request_body["sessions"][0]["participants"].append("stu-ghost")
    result = validate(request_body)
    assert result["feasible"] is False
    assert "unknown_participant" in codes(result)
    assert any(c.get("subject_id") == "stu-ghost" for c in result["conflicts"])


def test_session_requiring_a_resource_class_that_was_not_supplied(request_body: dict) -> None:
    request_body["resources"] = []
    result = validate(request_body)
    assert result["feasible"] is False
    assert "unknown_resource" in codes(result)


def test_participant_busy_for_the_whole_horizon(request_body: dict) -> None:
    request_body["participants"][0]["busy"] = [
        {"start": "2026-09-07T06:00:00.000Z", "end": "2026-09-11T18:00:00.000Z"}
    ]
    result = validate(request_body)
    assert result["feasible"] is False
    assert "participant_fully_busy" in codes(result)


def test_overlapping_busy_windows_are_not_double_counted(request_body: dict) -> None:
    # Two overlapping 1h blocks remove 1h of availability, not 2h. Getting this wrong would
    # declare feasible schedules infeasible.
    request_body["participants"][0]["busy"] = [
        {"start": "2026-09-07T08:00:00.000Z", "end": "2026-09-07T09:00:00.000Z"},
        {"start": "2026-09-07T08:30:00.000Z", "end": "2026-09-07T09:00:00.000Z"},
    ]
    assert validate(request_body)["feasible"] is True


def test_inverted_horizon(request_body: dict) -> None:
    request_body["horizon"]["start"], request_body["horizon"]["end"] = (
        request_body["horizon"]["end"],
        request_body["horizon"]["start"],
    )
    assert validate(request_body)["feasible"] is False


def test_a_non_object_payload_does_not_crash_the_service() -> None:
    result = validate(["not", "a", "request"])
    assert result["feasible"] is False
    assert "schema_invalid" in codes(result)


# --- Per-type constraint params (#361) ----------------------------------------------------
# Each constraint type's `params` is a schema in the contract, so a wrong or missing key fails
# here, naming the key, instead of reaching `solve.py` as a KeyError or a silently ignored typo.


def _opening_hours(**params: object) -> dict:
    return {"type": "opening_hours", "params": params}


def test_opening_hours_missing_start_names_the_key(request_body: dict) -> None:
    request_body["hard"] = [_opening_hours(end="17:00")]
    result = validate(request_body)
    assert result["feasible"] is False
    assert codes(result) == {"schema_invalid"}
    assert any(
        "hard/0/params" in c["message"] and "'start'" in c["message"] for c in result["conflicts"]
    )


def test_opening_hours_without_params_is_rejected(request_body: dict) -> None:
    request_body["hard"] = [{"type": "opening_hours"}]
    result = validate(request_body)
    assert result["feasible"] is False
    assert any("'params'" in c["message"] for c in result["conflicts"])


def test_opening_hours_accepts_start_and_end_alone(request_body: dict) -> None:
    request_body["hard"] = [_opening_hours(start="08:00", end="18:00")]
    assert validate(request_body)["feasible"] is True


def test_opening_hours_accepts_named_days(request_body: dict) -> None:
    request_body["hard"] = [_opening_hours(days=["mon", "wed", "fri"], start="08:00", end="18:00")]
    assert validate(request_body)["feasible"] is True


@pytest.mark.parametrize(
    "params",
    [
        {"start": "8:00", "end": "17:00"},  # not zero-padded
        {"start": "08:00", "end": "24:00"},  # 24:00 is not a clock time
        {"start": "08:00:00", "end": "17:00"},  # seconds are not part of the shape
        {"start": "08:00", "end": "17:00", "days": ["monday"]},
        {"start": "08:00", "end": "17:00", "days": []},
        {"start": "08:00", "end": "17:00", "days": ["mon", "mon"]},
        {"start": "08:00", "end": "17:00", "tz": "Europe/Zagreb"},  # unknown key
    ],
)
def test_opening_hours_rejects_a_malformed_param(request_body: dict, params: dict) -> None:
    request_body["hard"] = [{"type": "opening_hours", "params": params}]
    result = validate(request_body)
    assert result["feasible"] is False
    assert codes(result) == {"schema_invalid"}


@pytest.mark.parametrize("start, end", [("17:00", "08:00"), ("09:00", "09:00")])
def test_opening_hours_end_must_follow_start(request_body: dict, start: str, end: str) -> None:
    # The schema cannot compare two keys; without this check the window closes every day and
    # the solve comes back infeasible with no hint why.
    request_body["hard"] = [_opening_hours(start=start, end=end)]
    result = validate(request_body)
    assert result["feasible"] is False
    assert codes(result) == {"schema_invalid"}
    assert "hard/0/params" in result["conflicts"][0]["message"]


@pytest.mark.parametrize("params", [{"min_gap_min": -5}, {"min_gap_min": 7.5}, {"gap": 10}])
def test_min_gap_rejects_a_malformed_param(request_body: dict, params: dict) -> None:
    request_body["hard"] = [{"type": "min_gap_between_sessions", "params": params}]
    assert codes(validate(request_body)) == {"schema_invalid"}


def test_min_gap_params_are_optional(request_body: dict) -> None:
    request_body["hard"] = [{"type": "min_gap_between_sessions"}]
    assert validate(request_body)["feasible"] is True


@pytest.mark.parametrize("params", [{"max": -1}, {"max": "2"}, {"cap": 2}])
def test_max_sessions_per_day_rejects_a_malformed_param(request_body: dict, params: dict) -> None:
    request_body["soft"] = [{"type": "max_sessions_per_day", "params": params, "weight": 1}]
    assert codes(validate(request_body)) == {"schema_invalid"}


@pytest.mark.parametrize(
    "kind, constraint_type",
    [
        ("hard", "no_double_booking"),
        ("hard", "resource_capacity"),
        ("hard", "session_window"),
        ("soft", "compactness"),
        ("soft", "preferred_time_of_day"),
        ("soft", "fair_load"),
        ("soft", "minimise_span"),
    ],
)
def test_types_without_params_reject_any_key(
    request_body: dict, kind: str, constraint_type: str
) -> None:
    constraint: dict = {"type": constraint_type}
    if kind == "soft":
        constraint["weight"] = 1
    request_body[kind] = [{**constraint, "params": {}}]
    assert validate(request_body)["feasible"] is True, "an empty params object stays valid"

    request_body[kind] = [{**constraint, "params": {"max": 2}}]
    assert codes(validate(request_body)) == {"schema_invalid"}
