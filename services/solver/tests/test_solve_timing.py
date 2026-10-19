"""NFR-4 names two numbers, a first feasible schedule within 10 s and an optimised one within
60 s, and #723 asks for the first one to be reported on its own, not only the total. A job's
timings go to the log, one line per job. They stay out of the result, since a field there is a
contract change (all three sign)."""

from __future__ import annotations

import copy
import logging
import re

import pytest

from app.contract import validator_for
from app.solve import solve

from .test_contract import load_fixture

TIMING = re.compile(
    r"solve job=(?P<job>\S+) status=(?P<status>\S+) solver_version=\S+ sessions=(?P<sessions>\d+)"
    r" participants=(?P<participants>\d+) first_feasible_s=(?P<first>\S+)"
    r" optimise_s=(?P<optimise>\S+) alternatives_s=(?P<alternatives>\S+) total_s=(?P<total>\S+)"
    r" workers=(?P<workers>\d+) os_cpus=(?P<cpus>\d+)"
)


@pytest.fixture()
def request_body() -> dict:
    return copy.deepcopy(load_fixture("solve-request.valid.json"))


def _timing_lines(caplog: pytest.LogCaptureFixture) -> list[re.Match[str]]:
    return [
        match
        for record in caplog.records
        if record.name == "kairos.solver" and (match := TIMING.fullmatch(record.getMessage()))
    ]


def test_a_solved_job_logs_its_first_feasible_time_apart_from_its_total(
    request_body: dict, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="kairos.solver"):
        result = solve(request_body)

    [line] = _timing_lines(caplog)
    assert line["job"] == result["job_id"]
    assert line["status"] == result["status"] == "succeeded"
    assert int(line["sessions"]) == len(request_body["sessions"])
    assert int(line["participants"]) == len(request_body["participants"])
    first, total = float(line["first"]), float(line["total"])
    assert 0 <= first <= total


def test_a_job_with_soft_rules_logs_each_phase(
    request_body: dict, caplog: pytest.LogCaptureFixture
) -> None:
    request_body["soft"] = [{"type": "compactness", "weight": 1}]
    with caplog.at_level(logging.INFO, logger="kairos.solver"):
        solve(request_body)

    [line] = _timing_lines(caplog)
    phases = float(line["first"]) + float(line["optimise"]) + float(line["alternatives"])
    assert float(line["optimise"]) > 0
    assert phases <= float(line["total"])


def test_a_job_refused_before_solving_logs_no_solver_time(
    request_body: dict, caplog: pytest.LogCaptureFixture
) -> None:
    request_body["participants"][0]["busy"] = [
        {"start": request_body["horizon"]["start"], "end": request_body["horizon"]["end"]}
    ]
    with caplog.at_level(logging.INFO, logger="kairos.solver"):
        result = solve(request_body)

    assert result["status"] == "infeasible"
    [line] = _timing_lines(caplog)
    assert line["first"] == "none"


def test_timings_stay_out_of_the_result(request_body: dict) -> None:
    result = solve(request_body)
    errors = list(validator_for("SolveResult").iter_errors(result))
    assert not errors
    assert not any("time" in key or key.endswith("_s") for key in result)


def test_the_service_sends_the_line_to_its_logs() -> None:
    import app.main  # noqa: F401  (configures the logger on import)

    solve_log = logging.getLogger("kairos.solver")
    assert solve_log.isEnabledFor(logging.INFO)
    assert any(isinstance(h, logging.StreamHandler) for h in solve_log.handlers)
