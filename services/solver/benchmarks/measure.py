"""Time NFR-4 on the machine this runs on (#723): the 200-participant school's first feasible
schedule (NFR-4 asks for 10 s) and its optimised one (60 s), a few runs back to back.

The first number is phase one alone, built and solved exactly as `test_benchmark_performance.py`
times it; the second is the whole public `solve()`, ranks and all. The image carries this file
and its fixtures, so on Railway, from a shell in the solver service:

    python benchmarks/measure.py --runs 4

`--workers` tries another CP-SAT worker count without a deploy. Anything but the shipped one
measures a different solver, so a change that wins here still bumps `SERVICE_VERSION`.
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import time
from pathlib import Path

from app import solve as solver_module
from app.contract import solver_version

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def _cgroup_cpus() -> str:
    """The container's CPU limit, which `os.cpu_count()` doesn't see (cgroup v2)."""
    try:
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()
    except (OSError, ValueError):
        return "unknown"
    return "none" if quota == "max" else f"{int(quota) / int(period):g}"


def _first_feasible(request: dict) -> tuple[str, float]:
    ctx = solver_module._build_model(request)
    started = time.perf_counter()
    solver, status, _ = solver_module._solve_phase_one(ctx)
    return solver.StatusName(status), time.perf_counter() - started


def _optimised(request: dict) -> tuple[str, float, int]:
    started = time.perf_counter()
    result = solver_module.solve(request)
    return result["status"], time.perf_counter() - started, len(result["solutions"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--runs", type=int, default=4)
    parser.add_argument("--fixture", default="school-200-students.json")
    parser.add_argument("--workers", type=int, default=solver_module.SEARCH_WORKERS)
    args = parser.parse_args()

    solver_module.SEARCH_WORKERS = args.workers
    request = json.loads((FIXTURES / args.fixture).read_text(encoding="utf-8"))
    print(
        f"{args.fixture}: {len(request['participants'])} participants, "
        f"{len(request['sessions'])} sessions; solver {solver_version()}, "
        f"{args.workers} workers, os_cpus={os.cpu_count()}, cgroup_cpus={_cgroup_cpus()}"
    )

    firsts: list[float] = []
    totals: list[float] = []
    for run in range(1, args.runs + 1):
        first_status, first = _first_feasible(request)
        status, total, ranks = _optimised(request)
        firsts.append(first)
        totals.append(total)
        print(
            f"run {run}: first feasible {first:5.1f} s ({first_status}), "
            f"optimised {total:5.1f} s ({status}, {ranks} ranks)"
        )

    print(
        f"first feasible: max {max(firsts):.1f} s, median {statistics.median(firsts):.1f} s "
        f"(NFR-4: 10 s); optimised: max {max(totals):.1f} s, "
        f"median {statistics.median(totals):.1f} s (NFR-4: 60 s)"
    )


if __name__ == "__main__":
    main()
