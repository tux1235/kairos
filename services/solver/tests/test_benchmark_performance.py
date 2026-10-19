"""NFR-4 names two separate checkpoints of the same (eventually async) job: "first feasible
< 10s" and "optimised < 60s". They're tested separately here rather than both against one call
to `solve()`, because the school fixture declares soft constraints (`compactness`, `fair_load`)
as part of its own realistic shape — once #320 made those genuinely optimised rather than
merely reported, a single synchronous `solve()` call legitimately wants more than 10s to search
for improvement on a 200-participant model, and squeezing that search under the "first
feasible" ceiling was never what NFR-4 asked for.

The first-feasible test below calls the objective-free phase directly (the same one `solve()`
itself runs first, and the only one it runs at all when nothing is declared to optimise) so its
timing is immune to how long — or whether — a later optimising pass takes.

All three are wall-clock checks, so they carry the `benchmark` mark (#639): a PR runner shares
its CPU with every other package's suite, and the weekly CI run measures them instead.
"""

from __future__ import annotations

import json
import time

import pytest
from ortools.sat.python import cp_model

from app.contract import REPO_ROOT
from app.solve import MAX_SOLVE_SECONDS, _build_model, _new_solver, solve

BENCHMARK_FIXTURES_DIR = REPO_ROOT / "services" / "solver" / "benchmarks" / "fixtures"


def _load(name: str) -> dict:
    with (BENCHMARK_FIXTURES_DIR / name).open(encoding="utf-8") as handle:
        return json.load(handle)


pytestmark = pytest.mark.benchmark


def test_school_200_students_reaches_a_first_feasible_schedule_within_ten_seconds() -> None:
    # A shared CI runner's performance for a CPU-bound CP-SAT search varies enough that even
    # this exact model — confirmed unchanged from #306's own already-merged benchmark, by
    # calling the same objective-free `_build_model` it always used — has occasionally needed
    # more than one attempt to land inside NFR-4's 10s window. One retry (a fresh solver against
    # the same, already-built model) absorbs that kind of transient contention without
    # weakening what the test actually checks: it must still succeed within 10s on some attempt,
    # not "eventually, given enough tries" — a second consecutive miss still fails the test.
    request = _load("school-200-students.json")
    ctx = _build_model(request)

    attempts = []
    for _ in range(2):
        started = time.perf_counter()
        solver = _new_solver(MAX_SOLVE_SECONDS, stop_after_first_solution=True)
        status = solver.Solve(ctx.model)
        elapsed = time.perf_counter() - started
        attempts.append(f"{status} in {elapsed:.1f}s")
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE) and elapsed < 10:
            return

    raise AssertionError(f"neither attempt reached a feasible schedule within 10s: {attempts}")


def test_school_200_students_optimises_within_a_generous_budget() -> None:
    # NFR-4's other number: "optimised < 60s". Goes through the full public solve() — the two
    # time-boxed phases, the hint hand-off, the two alternative ranks (#413), everything a real
    # request would hit. Their budgets add to about 40s; the ceiling leaves margin under 60s
    # for process/model-build overhead and hardware variance.
    request = _load("school-200-students.json")

    started = time.perf_counter()
    result = solve(request)
    elapsed = time.perf_counter() - started

    assert result["status"] == "succeeded", result.get("error")
    assert elapsed < 55, f"took {elapsed:.1f}s, NFR-4 asks for under 60s"


def test_nfr4_sized_school_first_feasible_and_optimised_in_time() -> None:
    # The school above is SSD D-1's 25 subjects; NFR-4 itself names 60 events and 200 people
    # (#723). Same two numbers, same single retry for a busy runner on the first one.
    request = _load("school-200-students-60-exams.json")
    ctx = _build_model(request)

    attempts = []
    for _ in range(2):
        started = time.perf_counter()
        solver = _new_solver(MAX_SOLVE_SECONDS, stop_after_first_solution=True)
        status = solver.Solve(ctx.model)
        elapsed = time.perf_counter() - started
        attempts.append(f"{status} in {elapsed:.1f}s")
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE) and elapsed < 10:
            break
    else:
        raise AssertionError(f"neither attempt was feasible within 10s: {attempts}")

    started = time.perf_counter()
    result = solve(request)
    elapsed = time.perf_counter() - started
    assert result["status"] == "succeeded", result.get("error")
    assert elapsed < 55, f"took {elapsed:.1f}s, NFR-4 asks for under 60s"


def test_club_6_coaches_also_solves_promptly() -> None:
    # Not named by NFR-4, but cheap insurance the model isn't overfit to the school shape.
    request = _load("club-6-coaches.json")

    started = time.perf_counter()
    result = solve(request)
    elapsed = time.perf_counter() - started

    assert result["status"] == "succeeded", result.get("error")
    assert elapsed < 20
