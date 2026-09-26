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
