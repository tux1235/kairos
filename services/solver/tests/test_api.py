"""The HTTP surface and the job lifecycle, including that responses match the contract."""

from __future__ import annotations

import copy
from datetime import timedelta
from itertools import pairwise
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.contract import validator_for
from app.main import app
from app.validate import parse_instant

from .test_contract import load_fixture

client = TestClient(app)


@pytest.fixture()
def request_body() -> dict:
    return copy.deepcopy(load_fixture("solve-request.valid.json"))


def assert_matches(definition: str, payload: dict) -> None:
    errors = sorted(validator_for(definition).iter_errors(payload), key=lambda e: list(e.path))
    assert not errors, [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in errors]


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "solver"


def test_validate_returns_a_contract_shaped_result(request_body: dict) -> None:
    response = client.post("/validate", json=request_body)
    assert response.status_code == 200
    assert_matches("ValidateResult", response.json())
    assert response.json()["feasible"] is True


def test_validate_returns_200_for_a_well_formed_but_infeasible_request(request_body: dict) -> None:
    request_body["sessions"][0]["participants"].append("stu-ghost")
    response = client.post("/validate", json=request_body)
    # An infeasible request is a successful validation, not a client error.
    assert response.status_code == 200
    assert response.json()["feasible"] is False


def test_solve_accepts_and_then_reports(request_body: dict) -> None:
    accepted = client.post("/solve", json=request_body)
    assert accepted.status_code == 202
    assert_matches("SolveAccepted", accepted.json())

    job_id = accepted.json()["job_id"]
    result = client.get(f"/solve/{job_id}")
    assert result.status_code == 200
    assert_matches("SolveResult", result.json())

    body = result.json()
    assert body["status"] == "succeeded"
    assert body["solver_version"] == accepted.json()["solver_version"]


def test_every_session_is_placed_exactly_once(request_body: dict) -> None:
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    solution = client.get(f"/solve/{job_id}").json()["solutions"][0]

    placed = [assignment["session_id"] for assignment in solution["assignments"]]
    assert sorted(placed) == sorted(session["id"] for session in request_body["sessions"])


def test_a_participant_is_never_in_two_places_at_once(request_body: dict) -> None:
    # The hard constraint the whole product rests on. Even the greedy stub must not break it.
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    solution = client.get(f"/solve/{job_id}").json()["solutions"][0]

    sessions = {session["id"]: session for session in request_body["sessions"]}
    by_participant: dict[str, list[tuple[str, str]]] = {}
    for assignment in solution["assignments"]:
        for participant_id in sessions[assignment["session_id"]]["participants"]:
            by_participant.setdefault(participant_id, []).append(
                (assignment["start"], assignment["end"])
            )

    for participant_id, intervals in by_participant.items():
        intervals.sort()
        for earlier, later in pairwise(intervals):
            assert earlier[1] <= later[0], f"{participant_id} double-booked"


def test_placements_avoid_declared_busy_time(request_body: dict) -> None:
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    solution = client.get(f"/solve/{job_id}").json()["solutions"][0]

    maths = next(a for a in solution["assignments"] if a["session_id"] == "exam-maths")
    # stu-1 is busy 08:00–10:00 on 7 Sep and sits the maths exam.
    assert not (maths["start"] < "2026-09-07T10:00:00Z" and maths["end"] > "2026-09-07T08:00:00Z")


def test_declared_min_gap_is_honoured_not_merely_accepted(request_body: dict) -> None:
    # The fixture asks for 60 minutes between a student's exams. stu-2 sits both.
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    solution = client.get(f"/solve/{job_id}").json()["solutions"][0]

    sessions = {session["id"]: session for session in request_body["sessions"]}
    mine = sorted(
        (parse_instant(a["start"]), parse_instant(a["end"]))
        for a in solution["assignments"]
        if "stu-2" in sessions[a["session_id"]]["participants"]
    )
    assert len(mine) == 2
    for earlier, later in pairwise(mine):
        assert later[0] - earlier[1] >= timedelta(minutes=60)


def test_max_per_day_is_counted_in_the_local_calendar(request_body: dict) -> None:
    # stu-2 declares max_per_day: 1 and sits two exams, so they must land on different days —
    # and "day" means a day in the horizon's zone, not a UTC day.
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    solution = client.get(f"/solve/{job_id}").json()["solutions"][0]

    tz = ZoneInfo(request_body["horizon"]["tz"])
    sessions = {session["id"]: session for session in request_body["sessions"]}
    days = [
        parse_instant(a["start"]).astimezone(tz).date()
        for a in solution["assignments"]
        if "stu-2" in sessions[a["session_id"]]["participants"]
    ]
    assert len(days) == len(set(days))


def test_solve_reports_infeasible_rather_than_inventing_a_schedule(request_body: dict) -> None:
    request_body["participants"][0]["busy"] = [
        {"start": "2026-09-07T06:00:00.000Z", "end": "2026-09-11T18:00:00.000Z"}
    ]
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    body = client.get(f"/solve/{job_id}").json()

    assert body["status"] == "infeasible"
    assert body["solutions"] == []
    assert body["error"]
    assert_matches("SolveResult", body)


def test_soft_constraints_are_evaluated_against_the_real_schedule(request_body: dict) -> None:
    # #320: soft constraints are genuinely optimised now, not merely declared and left
    # unevaluated. Every soft constraint the fixture declares must be represented with a real
    # (non-placeholder) number — the exact optimum on this shared, multi-constraint fixture is
    # covered precisely by test_solve_soft_constraints.py's smaller, purpose-built cases.
    job_id = client.post("/solve", json=request_body).json()["job_id"]
    explanation = client.get(f"/solve/{job_id}").json()["solutions"][0]["explanation"]

    declared_types = {c["type"] for c in request_body["soft"]}
    reported_types = {v["constraint_type"] for v in explanation["violations"]}
    assert declared_types <= reported_types
    for violation in explanation["violations"]:
        assert violation["penalty"] >= 0
        assert violation["magnitude"] >= 0
    assert "not optimised" not in explanation["most_valuable_relaxation"].lower()


def test_unknown_job_id_is_a_404_not_an_empty_success() -> None:
    response = client.get("/solve/does-not-exist")
    assert response.status_code == 404
    assert response.json()["status"] == "failed"
