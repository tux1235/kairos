"""The CP-SAT model over the contract's five hard-constraint types (#306, SSD §10 P4).

Replaces the P0 greedy placer. It finds and honestly reports a single *feasible* schedule —
soft-constraint optimisation, ranked solutions and the richer explanation fields are follow-up
issues, tracked separately from #306. `stop_after_first_solution` is set deliberately: with no
objective to optimise, searching past the first feasible solution buys nothing.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from datetime import time as clock_time
from itertools import pairwise
from zoneinfo import ZoneInfo

from ortools.sat.python import cp_model

from .contract import solver_version
from .validate import parse_instant, validate

#: A genuine safety cap so a synchronous POST /solve can never hang, independent of whatever
#: ceiling a benchmark test asserts against. Left close to NFR-4's 10s rather than an
#: arbitrarily tighter margin — this is a satisfiability search, not an optimisation with
#: diminishing returns, so the cap should buy CP-SAT real search time on slower hardware
#: (a shared CI runner solves the school fixture several times slower than a dev laptop) rather
#: than protect against a scenario (a runaway optimisation) that doesn't apply here.
MAX_SOLVE_SECONDS = 9.5

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def _minutes_from_datetime(instant: datetime, horizon_start: datetime) -> int:
    return int((instant - horizon_start).total_seconds() // 60)


def _minutes_from_instant(instant: str, horizon_start: datetime) -> int:
    return _minutes_from_datetime(parse_instant(instant), horizon_start)


def _instant_from_minutes(minutes: int, horizon_start: datetime) -> str:
    return (horizon_start + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")


def _day_boundaries(horizon_start: datetime, horizon_end_min: int, tz: ZoneInfo) -> list[int]:
    """Minute offsets of local-calendar-day boundaries spanning the horizon, from 0 to
    ``horizon_end_min`` inclusive. Walked day by day through `ZoneInfo` rather than divided by a
    fixed 1440 — a DST transition inside the horizon changes the UTC offset partway through
    without shifting any boundary's *local* midnight."""
    boundaries = [0]
    cursor_date = horizon_start.astimezone(tz).date()
    while boundaries[-1] < horizon_end_min:
        cursor_date += timedelta(days=1)
        midnight_local = datetime.combine(cursor_date, clock_time(0, 0), tzinfo=tz)
        boundaries.append(min(_minutes_from_datetime(midnight_local, horizon_start), horizon_end_min))
    return boundaries


def _closed_ranges_for_opening_hours(
    params: dict, horizon_start: datetime, horizon_end_min: int, tz: ZoneInfo
) -> list[tuple[int, int]]:
    """The minute ranges *outside* an `opening_hours` constraint's allowed local window, across
    every calendar day the horizon touches. A day whose weekday isn't listed is closed in full;
    an allowed day is closed before `start` and after `end`, each resolved in that day's own
    local time via `ZoneInfo` (DST-safe for the same reason `_day_boundaries` is)."""
    allowed_days = set(params.get("days", WEEKDAYS))
    open_start = clock_time.fromisoformat(params["start"])
    open_end = clock_time.fromisoformat(params["end"])

    closed: list[tuple[int, int]] = []
    boundaries = _day_boundaries(horizon_start, horizon_end_min, tz)
    for day_lo, day_hi in pairwise(boundaries):
        if day_hi <= day_lo:
            continue
        day_date = (horizon_start + timedelta(minutes=day_lo)).astimezone(tz).date()
        if WEEKDAYS[day_date.weekday()] not in allowed_days:
            closed.append((day_lo, day_hi))
            continue

        open_lo = max(
            day_lo, _minutes_from_datetime(datetime.combine(day_date, open_start, tzinfo=tz), horizon_start)
        )
        open_hi = min(
            day_hi, _minutes_from_datetime(datetime.combine(day_date, open_end, tzinfo=tz), horizon_start)
        )
        if open_lo > day_lo:
            closed.append((day_lo, open_lo))
        if open_hi < day_hi:
            closed.append((open_hi, day_hi))
    return closed


def _blocked_interval(model: cp_model.CpModel, lo: int, hi: int, name: str) -> cp_model.IntervalVar:
    return model.NewIntervalVar(lo, hi - lo, hi, name)


class _Model:
    """What `_build_model` hands `_result_from_solution` — the CP-SAT model plus the lookups
    needed to read a solution back out of it. Not a general-purpose type; scoped to one solve."""

    def __init__(self, model: cp_model.CpModel, horizon_start: datetime, sessions_by_id: dict) -> None:
        self.model = model
        self.horizon_start = horizon_start
        self.sessions_by_id = sessions_by_id
        self.session_start: dict[str, cp_model.IntVar] = {}
        self.resource_choice: dict[str, dict[str, cp_model.IntVar]] = {}


def _build_model(request: dict) -> _Model:
    horizon_start = parse_instant(request["horizon"]["start"])
    horizon_end = parse_instant(request["horizon"]["end"])
    horizon_end_min = _minutes_from_datetime(horizon_end, horizon_start)
    tz = ZoneInfo(request["horizon"]["tz"])
    hard = request.get("hard", [])

    sessions = request["sessions"]
    sessions_by_id = {s["id"]: s for s in sessions}
    participants = {p["id"]: p for p in request["participants"]}
    resources = {r["id"]: r for r in request.get("resources", [])}
    resources_by_class: dict[str, list[str]] = {}
    for resource in resources.values():
        resources_by_class.setdefault(resource["class"], []).append(resource["id"])

    model = cp_model.CpModel()
    ctx = _Model(model, horizon_start, sessions_by_id)

    session_interval: dict[str, cp_model.IntervalVar] = {}
    for session in sessions:
        sid = session["id"]
        duration = session["duration_min"]
        lo, hi = 0, horizon_end_min - duration

        window = session.get("window")
        if window is not None:
            lo = max(lo, _minutes_from_instant(window["start"], horizon_start))
            hi = min(hi, _minutes_from_instant(window["end"], horizon_start) - duration)

        fixed_at = session.get("fixed_at")
        if fixed_at is not None:
            lo = hi = _minutes_from_instant(fixed_at, horizon_start)

        start_var = model.NewIntVar(lo, hi, f"start_{sid}")
        ctx.session_start[sid] = start_var
        session_interval[sid] = model.NewFixedSizeIntervalVar(start_var, duration, f"iv_{sid}")

    # no_double_booking: one NoOverlap group per participant, seeded with their own sessions
    # and their declared busy time as fixed intervals in the *same* group (not a domain check —
    # two of the participant's own sessions must not overlap each other either).
    participant_intervals: dict[str, list[cp_model.IntervalVar]] = {pid: [] for pid in participants}
    for session in sessions:
        for pid in session["participants"]:
            participant_intervals[pid].append(session_interval[session["id"]])
    for pid, participant in participants.items():
        for i, busy in enumerate(participant.get("busy", [])):
            lo = _minutes_from_instant(busy["start"], horizon_start)
            hi = _minutes_from_instant(busy["end"], horizon_start)
            if hi > lo:
                participant_intervals[pid].append(_blocked_interval(model, lo, hi, f"busy_{pid}_{i}"))

    # resource_capacity: exclusivity (NoOverlap) is the unconditional default — matches the
    # stub's behaviour, so a request that never declares this constraint sees no change.
    # Declaring it switches the named resources to a headcount-weighted Cumulative instead.
    capacitated_resources: set[str] = set()
    for constraint in hard:
        if constraint["type"] == "resource_capacity":
            capacitated_resources.update(constraint.get("applies_to") or resources.keys())

    resource_occupancy: dict[str, list[tuple[cp_model.IntervalVar, int]]] = {rid: [] for rid in resources}
    for rid, resource in resources.items():
        for i, busy in enumerate(resource.get("busy", [])):
            lo = _minutes_from_instant(busy["start"], horizon_start)
            hi = _minutes_from_instant(busy["end"], horizon_start)
            if hi > lo:
                resource_occupancy[rid].append(
                    (_blocked_interval(model, lo, hi, f"rbusy_{rid}_{i}"), resource["capacity"])
                )

    # A session only names a resource_class; the model picks one concrete resource per session
    # via an exactly-one boolean over that class's candidates, each carrying an optional
    # interval (same timing as the session, only "present" in its resource's NoOverlap/
    # Cumulative group when chosen).
    for session in sessions:
        resource_class = session.get("resource_class")
        if resource_class is None:
            continue
        sid = session["id"]
        candidates = resources_by_class.get(resource_class, [])
        chosen: dict[str, cp_model.IntVar] = {}
        for rid in candidates:
            choose = model.NewBoolVar(f"choose_{sid}_{rid}")
            chosen[rid] = choose
            optional_interval = model.NewOptionalFixedSizeIntervalVar(
                ctx.session_start[sid], session["duration_min"], choose, f"opt_{sid}_{rid}"
            )
            resource_occupancy[rid].append((optional_interval, len(session["participants"])))
        model.AddExactlyOne(chosen.values())
        ctx.resource_choice[sid] = chosen

    # opening_hours: modelled as the closed-hours complement, added as extra fixed intervals
    # into whichever entity's occupancy group is already enforcing no-overlap for it — reusing
    # that machinery rather than a separate allowed-window mechanism.
    for constraint in hard:
        if constraint["type"] != "opening_hours":
            continue
        closed_ranges = _closed_ranges_for_opening_hours(constraint["params"], horizon_start, horizon_end_min, tz)
        targets = constraint.get("applies_to") or list(resources.keys())
        closed_intervals = [
            _blocked_interval(model, lo, hi, f"closed_{lo}_{hi}") for lo, hi in closed_ranges
        ]
        for target_id in targets:
            if target_id in resources:
                capacity = resources[target_id]["capacity"]
                resource_occupancy[target_id].extend((iv, capacity) for iv in closed_intervals)
            elif target_id in participants:
                participant_intervals[target_id].extend(closed_intervals)
            elif target_id in session_interval:
                model.AddNoOverlap([session_interval[target_id], *closed_intervals])

    for rid, entries in resource_occupancy.items():
        if not entries:
            continue
        intervals = [interval for interval, _ in entries]
        if rid in capacitated_resources:
            demands = [demand for _, demand in entries]
            model.AddCumulative(intervals, demands, resources[rid]["capacity"])
        else:
            model.AddNoOverlap(intervals)

    for intervals in participant_intervals.values():
        if intervals:
            model.AddNoOverlap(intervals)

    # min_gap_between_sessions: a separate NoOverlap group per participant, over intervals
    # padded by the gap at the end only — two padded intervals not overlapping is exactly
    # "at least `gap` apart", and busy time is deliberately excluded (the gap is a courtesy
    # between the participant's own sessions, not a buffer around their outside commitments).
    min_gap = max(
        (
            constraint.get("params", {}).get("min_gap_min", 0)
            for constraint in hard
            if constraint["type"] == "min_gap_between_sessions"
        ),
        default=0,
    )
    if min_gap > 0:
        for pid, participant in participants.items():
            own = [s["id"] for s in sessions if pid in s["participants"]]
            if len(own) < 2:
                continue
            padded = [
                model.NewFixedSizeIntervalVar(
                    ctx.session_start[sid], sessions_by_id[sid]["duration_min"] + min_gap, f"gap_{pid}_{sid}"
                )
                for sid in own
            ]
            model.AddNoOverlap(padded)

    # max_per_day: a plain participant field (SolveRequest, not a named hard-constraint type),
    # counted per session per local-calendar day rather than per (participant, session) — a
    # session's day only depends on its own start time, so one set of day-membership booleans
    # per session is shared across every participant who needs it.
    relevant_sessions = {
        session["id"]
        for session in sessions
        if any(participants[pid].get("max_per_day") is not None for pid in session["participants"])
    }
    if relevant_sessions:
        boundaries = _day_boundaries(horizon_start, horizon_end_min, tz)
        day_ranges = list(pairwise(boundaries))

        day_bools: dict[str, list[cp_model.IntVar]] = {}
        for sid in relevant_sessions:
            bools = []
            for j, (lo, hi) in enumerate(day_ranges):
                on_day = model.NewBoolVar(f"day_{sid}_{j}")
                model.Add(ctx.session_start[sid] >= lo).OnlyEnforceIf(on_day)
                model.Add(ctx.session_start[sid] < hi).OnlyEnforceIf(on_day)
                bools.append(on_day)
            model.AddExactlyOne(bools)
            day_bools[sid] = bools

        for pid, participant in participants.items():
            limit = participant.get("max_per_day")
            if limit is None:
                continue
            own = [s["id"] for s in sessions if pid in s["participants"] and s["id"] in day_bools]
            for j in range(len(day_ranges)):
                model.Add(sum(day_bools[sid][j] for sid in own) <= limit)

    return ctx


def _solve_model(model: cp_model.CpModel) -> tuple[cp_model.CpSolver, cp_model.CpSolverStatus]:
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = MAX_SOLVE_SECONDS
    solver.parameters.stop_after_first_solution = True
    # A shared CI runner may expose fewer usable cores than it reports; ask for a generous
    # worker count anyway — CP-SAT clamps to what's actually available, and running the
    # portfolio search single-threaded (the default if this is left unset in some environments)
    # is the difference between the school fixture solving in ~2s and timing out at the cap.
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)
    return solver, status


def _result_from_solution(
    request: dict, solver: cp_model.CpSolver, status: cp_model.CpSolverStatus, ctx: _Model, job_id: str
) -> dict:
    if status == cp_model.INFEASIBLE:
        return {
            "job_id": job_id,
            "status": "infeasible",
            "progress": 1.0,
            "solver_version": solver_version(),
            "solutions": [],
            "error": "CP-SAT proved no schedule satisfies every hard constraint.",
        }

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        # UNKNOWN (the time budget ran out before a verdict either way) or MODEL_INVALID. Not
        # "infeasible" — that would claim a schedule provably doesn't exist, which isn't known —
        # and not "succeeded", since there is nothing to return.
        return {
            "job_id": job_id,
            "status": "failed",
            "progress": 0.0,
            "solver_version": solver_version(),
            "solutions": [],
            "error": "The solver exceeded its time budget without finding or ruling out a feasible schedule.",
        }

    assignments: list[dict] = []
    starts: list[int] = []
    ends: list[int] = []
    for sid, start_var in ctx.session_start.items():
        start_min = solver.Value(start_var)
        end_min = start_min + ctx.sessions_by_id[sid]["duration_min"]
        starts.append(start_min)
        ends.append(end_min)

        assignment = {
            "session_id": sid,
            "start": _instant_from_minutes(start_min, ctx.horizon_start),
            "end": _instant_from_minutes(end_min, ctx.horizon_start),
        }
        chosen = ctx.resource_choice.get(sid)
        if chosen is not None:
            for rid, choose in chosen.items():
                if solver.Value(choose):
                    assignment["resource_id"] = rid
                    break
        assignments.append(assignment)

    assignments.sort(key=lambda a: a["start"])
    span_minutes = max(ends) - min(starts)

    return {
        "job_id": job_id,
        "status": "succeeded",
        "progress": 1.0,
        "solver_version": solver_version(),
        "solutions": [
            {
                "rank": 1,
                "score": -span_minutes,
                "assignments": assignments,
                "explanation": {
                    # Soft constraints are declared unevaluated rather than reported as
                    # satisfied — #306 covers hard constraints only; optimising these is a
                    # follow-up. Claiming they were honoured would be the exact silent-failure
                    # mode the contract exists to prevent.
                    "violations": [
                        {
                            "constraint_type": constraint["type"],
                            "magnitude": 0,
                            "penalty": 0,
                        }
                        for constraint in request.get("soft", [])
                    ],
                    "most_valuable_relaxation": (
                        "CP-SAT placed every session honouring every declared hard constraint. "
                        "No soft constraint was optimised in this run — ranking, the objective "
                        "functions and a real explanation are a follow-up to #306."
                    ),
                },
            }
        ],
    }


def solve(request: dict) -> dict:
    """Return a SolveResult body. Synchronous here; the async job queue is Dev B's own P4 work."""
    job_id = str(uuid.uuid4())
    verdict = validate(request)
    if not verdict["feasible"]:
        return {
            "job_id": job_id,
            "status": "infeasible",
            "progress": 1.0,
            "solver_version": solver_version(),
            "solutions": [],
            "error": "; ".join(conflict["message"] for conflict in verdict["conflicts"]),
        }

    ctx = _build_model(request)
    solver, status = _solve_model(ctx.model)
    return _result_from_solution(request, solver, status, ctx, job_id)
