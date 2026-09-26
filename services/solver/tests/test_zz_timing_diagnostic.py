"""TEMPORARY — not for merge. Prints real phase-by-phase CI timing for the school fixture so
the two-phase budget in solve.py can be calibrated against actual CI hardware instead of guesses
extrapolated from local timing. Delete this file once solve.py's constants are set for real.
"""

from __future__ import annotations

import json
import time

from ortools.sat.python import cp_model

from app.contract import REPO_ROOT
from app.solve import MAX_OPTIMIZING_TOTAL_SECONDS, _build_model, _new_solver

FIXTURE = REPO_ROOT / "services" / "solver" / "benchmarks" / "fixtures" / "school-200-students.json"


def test_zz_print_real_timing() -> None:
    with FIXTURE.open(encoding="utf-8") as f:
        request = json.load(f)

    lines = []
    t0 = time.perf_counter()
    ctx = _build_model(request)
    t1 = time.perf_counter()
    lines.append(f"build_model: {t1 - t0:.3f}s soft_terms={len(ctx.soft_terms)}")

    fast_solver = _new_solver(MAX_OPTIMIZING_TOTAL_SECONDS, stop_after_first_solution=True)
    fast_status = fast_solver.Solve(ctx.model)
    t2 = time.perf_counter()
    lines.append(f"phase1: wall={fast_solver.WallTime():.3f}s elapsed={t2 - t1:.3f}s status={fast_status}")

    if fast_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        remaining = MAX_OPTIMIZING_TOTAL_SECONDS - fast_solver.WallTime()
        lines.append(f"remaining_for_phase2: {remaining:.3f}s")
        if remaining > 0.3:
            for var in ctx.session_start.values():
                ctx.model.AddHint(var, fast_solver.Value(var))
            for choices in ctx.resource_choice.values():
                for choice_var in choices.values():
                    ctx.model.AddHint(choice_var, fast_solver.Value(choice_var))
            from app.solve import _set_objective

            _set_objective(ctx)
            opt_solver = _new_solver(remaining, stop_after_first_solution=False)
            t3 = time.perf_counter()
            opt_status = opt_solver.Solve(ctx.model)
            t4 = time.perf_counter()
            lines.append(
                f"phase2: wall={opt_solver.WallTime():.3f}s elapsed={t4 - t3:.3f}s status={opt_status}"
            )

    lines.append(f"total_elapsed: {time.perf_counter() - t0:.3f}s")
    # Deliberately failing assertion: pytest always shows the message on failure, regardless of
    # output-capture settings, unlike print() which CI may swallow for a passing test.
    assert False, "\n" + "\n".join(lines)
