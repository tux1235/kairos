"""NFR-4's timing half: a first feasible schedule for the synthetic 200-student school fixture
within 10s. Calls `solve()` directly, bypassing FastAPI, so the measurement is the solver's own
time and not process/HTTP overhead. `solve.py` itself caps CP-SAT at a lower internal time
budget (`MAX_SOLVE_SECONDS`); this test's 10s ceiling is the actual NFR-4 acceptance number and
leaves headroom above that internal cap for slower CI runners.
"""

from __future__ import annotations

import json
import time

from app.contract import REPO_ROOT
from app.solve import solve

BENCHMARK_FIXTURES_DIR = REPO_ROOT / "services" / "solver" / "benchmarks" / "fixtures"


def _load(name: str) -> dict:
    with (BENCHMARK_FIXTURES_DIR / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def test_school_200_students_reaches_a_first_feasible_schedule_within_ten_seconds() -> None:
    request = _load("school-200-students.json")

    started = time.perf_counter()
    result = solve(request)
    elapsed = time.perf_counter() - started

    assert result["status"] == "succeeded", result.get("error")
    assert elapsed < 10, f"took {elapsed:.1f}s, NFR-4 asks for under 10s"


def test_club_6_coaches_also_solves_promptly() -> None:
    # Not named by NFR-4, but cheap insurance the model isn't overfit to the school shape.
    request = _load("club-6-coaches.json")

    started = time.perf_counter()
    result = solve(request)
    elapsed = time.perf_counter() - started

    assert result["status"] == "succeeded", result.get("error")
    assert elapsed < 15
