"""The CP-SAT model over the contract's five hard-constraint types (#306), plus the five
soft-constraint types and a real explanation object (#320, SSD §10 P4), the job's `objective`
and up to three ranked solutions (#413), and optional attendance (#463, P5's max-attendance
objective): a session's `optional_participants` are left out only when no schedule has
everybody, and each `Assignment` says who.

Replaces the P0 greedy placer. Hard constraints are always satisfied when a schedule is
returned at all; soft constraints are genuinely optimised (weighted, minimised) when any are
declared, rather than merely reported as unevaluated. The `objective` breaks the ties they
leave open (see `_soft_rules`), and each alternative rank differs from the earlier ones by day
(see `_alternatives`).
"""

from __future__ import annotations

import logging
import math
import os
import time
import uuid
from bisect import bisect_right
from datetime import datetime, timedelta
from datetime import time as clock_time
from itertools import pairwise
from zoneinfo import ZoneInfo

from ortools.sat.python import cp_model

from .contract import solver_version
from .validate import parse_instant, validate

#: One line per job with its timings (#723): NFR-4's first feasible schedule apart from the total.
#: A log line rather than a result field, since a field is a contract change.
logger = logging.getLogger("kairos.solver")

#: A genuine safety cap so a synchronous POST /solve can never hang, independent of whatever
#: ceiling a benchmark test asserts against. Used as-is (the whole budget) when nothing is
#: declared to optimise — `stop_after_first_solution` means CP-SAT returns as soon as it finds
#: anything feasible, so this is a ceiling on how long that can take on slow hardware, not how
#: long it usually takes. Left close to NFR-4's 10s rather than an arbitrarily tighter margin,
#: since there's no diminishing-returns search past the first solution to protect against here.
MAX_SOLVE_SECONDS = 9.5

#: CP-SAT's parallel search workers. Why 4, and why not more, is in `_new_solver`.
SEARCH_WORKERS = 4

#: When soft constraints ARE declared, solving happens in two time-boxed phases (see
#: `_solve_model`), because enabling an objective measurably changes CP-SAT's search strategy —
#: observed on CI: the same model that reliably finds a first feasible solution in a couple of
#: seconds with `stop_after_first_solution` can return UNKNOWN (no solution at all) within a
#: much larger budget once it's minimising an objective instead. Phase one gets a fast,
#: satisfaction-only pass exactly like the no-soft-constraints case; phase two then searches for
#: improvement, seeded with phase one's answer as a hint so it can never end up with nothing.
#:
#: This is deliberately NOT sized to fit under NFR-4's 10s "first feasible" ceiling — that
#: ceiling describes phase one alone (see `test_benchmark_performance.py`, which times phase one
#: directly, immune to phase two's noise). Phase one still runs first here and typically
#: finishes in a couple of seconds, but genuinely optimising 400 soft-constraint terms over 200
#: participants can legitimately want much more; NFR-4's other explicit number — "optimised
#: <60s" — is what this budget is sized against instead, with real margin held back for
#: model-build overhead and hardware variance (a shared CI runner has shown several times the
#: wall time a dev laptop needs for the same model).
MAX_OPTIMIZING_TOTAL_SECONDS = 20.0

#: Below this, phase two isn't worth attempting — the overhead of standing up a second solver
#: buys no realistic chance of improving on phase one's answer.
MIN_OPTIMIZE_SECONDS = 0.5

#: Ranks 2 and 3 (#413). Each alternative gets up to `ALTERNATIVE_SECONDS` after rank 1's own
#: budget, so a full solve stays inside NFR-4's 60 s for an optimised answer (~20 + 2 × 10 s).
ALTERNATIVES = 2
ALTERNATIVE_SECONDS = 10.0

#: An alternative moves at least this share of the movable sessions (and at least one) to a
#: different local day than every earlier rank, so it's a schedule a coordinator can tell
#: apart, not the same one nudged by minutes.
ALTERNATIVE_MOVED_SHARE = 0.2

#: The job's `objective` weighs this share of the lowest declared rule's weight (of 1 when none
#: is declared), so it mostly shapes what the rules leave open (#413).
OBJECTIVE_TIE_BREAK = 0.1

#: Each soft rule's magnitudes are in its own unit (minutes, sessions, a count of avoided
#: windows), so weighting them raw let a minute-scale rule swamp a session-scale one at any
#: weights (#404). A rule's cost is therefore `weight × (its magnitudes' sum ÷ their worst
#: case)`: at most `weight` when every subject is as badly off as the rule allows, so weights
#: compare across units. CP-SAT's objective needs integer coefficients, so each rule's
#: `weight ÷ worst case` is scaled by this and rounded; at 10^9 the rounding stays well under
#: 1% for any horizon and roster this service accepts. Reported `penalty` values are the
#: unscaled cost, per subject.
OBJECTIVE_SCALE = 10**9

#: Optional attendance (#463) is carried through the soft-rule machinery under this
#: `_soft_rules`-only pseudo-type, so that `score` and the ranking account for who was left
#: out. It is never a `Violation.constraint_type` (that enum is closed, and nobody *declared*
#: attendance), so `_explanation` reports absences only through `most_valuable_relaxation`;
#: `Assignment.absent` is where a client reads who.
ABSENCE_RULE = "attendance"

#: Attendance is never traded for a preference: somebody is left out only when a *hard* rule
#: makes a schedule with everybody impossible. A rule's cost is at most its weight
#: (`OBJECTIVE_SCALE`), so one absence out of `worst` costs `weight ÷ worst` — setting the
#: absence rule's weight to `worst × the declared weights' total × this` keeps a single
#: absence dearer than every declared rule broken in full. Mirrors `OBJECTIVE_TIE_BREAK`,
#: which keeps the objective's own rule strictly cheaper than any declared one.
ABSENCE_PRECEDENCE = 2

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

#: The params defaults, documented in the contract's `*Params` schemas (#361);
#: `test_contract.py` fails if the two disagree. `opening_hours.days` defaults to `WEEKDAYS`.
DEFAULT_MIN_GAP_MIN = 0
DEFAULT_MAX_SESSIONS_PER_DAY = 1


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


def _week_boundaries(horizon_start: datetime, horizon_end_min: int, tz: ZoneInfo) -> list[int]:
    """`_day_boundaries` kept only at local Monday midnights, plus the horizon's two ends, so
    a week the horizon cuts is still one week (#446)."""
    days = _day_boundaries(horizon_start, horizon_end_min, tz)
    first = horizon_start.astimezone(tz).date()
    mondays = [
        minute
        for i, minute in enumerate(days[1:-1], start=1)
        if (first + timedelta(days=i)).weekday() == 0
    ]
    return [0, *mondays, horizon_end_min]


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


def _magnitude_var(model: cp_model.CpModel, expr, lo: int, hi: int, name: str) -> cp_model.IntVar:
    """A fresh IntVar pinned equal to `expr`, so a soft term's contribution is both a clean
    objective operand and a value `CpSolver.Value()` can read back after solving."""
    var = model.NewIntVar(lo, hi, name)
    model.Add(var == expr)
    return var


def _invited(session: dict) -> list[str]:
    """Everyone the session names, required first. A room must seat all of them (#463): leaving
    an optional person out frees their time, never a seat."""
    return [*session["participants"], *session.get("optional_participants", [])]


def _optional_slots(request: dict) -> int:
    """How many (session, optional participant) decisions this request asks the solver to make —
    the absence rule's worst case, and 0 when nothing is optional (#463)."""
    participants = {p["id"] for p in request["participants"]}
    return sum(
        1
        for session in request["sessions"]
        for pid in session.get("optional_participants", [])
        if pid in participants
    )


def _scoped_participants(constraint: dict, participants: dict) -> list[str]:
    """`applies_to` names ids generically (SSD: "sessions/participants/resources... omitted
    means all"); for the per-participant soft constraints, that means participant ids, and
    "all" means every participant in the request."""
    applies_to = constraint.get("applies_to")
    if not applies_to:
        return list(participants.keys())
    return [pid for pid in applies_to if pid in participants]


class _SoftTerm:
    """One soft constraint's contribution for one subject: `magnitude_var` in the rule's own
    unit, and `worst`, the most it can be. `rule` is the constraint's index in the request's
    `soft` list, so a rule's terms are scaled together (see `OBJECTIVE_SCALE`). `subject_id` is
    the participant this term is about, or `None` for a schedule-wide term (`minimise_span`)
    that isn't about any single entity."""

    __slots__ = ("constraint_type", "magnitude_var", "rule", "subject_id", "weight", "worst")

    def __init__(
        self,
        rule: int,
        constraint_type: str,
        weight: float,
        magnitude_var: cp_model.IntVar,
        worst: int,
        subject_id: str | None = None,
    ) -> None:
        self.rule = rule
        self.constraint_type = constraint_type
        self.weight = weight
        self.magnitude_var = magnitude_var
        self.worst = worst
        self.subject_id = subject_id


class _Model:
    """What `_build_model` hands `_result_from_solution` — the CP-SAT model plus the lookups
    needed to read a solution back out of it. Not a general-purpose type; scoped to one solve."""

    def __init__(self, model: cp_model.CpModel, horizon_start: datetime, sessions_by_id: dict) -> None:
        self.model = model
        self.horizon_start = horizon_start
        self.sessions_by_id = sessions_by_id
        self.session_start: dict[str, cp_model.IntVar] = {}
        self.resource_choice: dict[str, dict[str, cp_model.IntVar]] = {}
        #: (session id, participant id) → the literal that is true when that optional
        #: participant attends (#463). Empty unless some session has `optional_participants`.
        self.attendance: dict[tuple[str, str], cp_model.IntVar] = {}
        #: Implies every literal in `attendance`, so phase one can *assume* it and try a
        #: schedule with everybody before considering leaving anyone out (see `_solve_model`).
        #: None when nothing is optional.
        self.full_attendance: cp_model.IntVar | None = None
        self.soft_terms: list[_SoftTerm] = []
        #: True only once an optimising pass has actually returned values for `soft_terms`.
        #: False whenever they were never attempted, or attempted and fell back — in either
        #: case `soft_terms` is left empty, so `_explanation` needs this to tell "nothing was
        #: declared" apart from "something was declared but couldn't be evaluated this time".
        self.soft_terms_evaluated = False
        #: Wall time of each phase, for the job's log line (#723). `first_feasible_seconds` is
        #: None when phase one found nothing.
        self.first_feasible_seconds: float | None = None
        self.optimise_seconds = 0.0
        self.alternatives_seconds = 0.0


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

    # Optional attendance (#463): one literal per (session, optional participant), all of them
    # implied by `full_attendance` so phase one can assume everybody comes and only consider
    # leaving somebody out if that is impossible. An id that is already required for the same
    # session is not optional for it — `/validate` refuses that request, so this never fires on
    # a solve that got this far; it keeps the dict's keys unambiguous either way.
    for session in sessions:
        optional = [
            pid
            for pid in session.get("optional_participants", [])
            if pid in participants and pid not in session["participants"]
        ]
        if not optional:
            continue
        if ctx.full_attendance is None:
            ctx.full_attendance = model.NewBoolVar("full_attendance")
        for pid in optional:
            attend = model.NewBoolVar(f"attend_{session['id']}_{pid}")
            model.AddImplication(ctx.full_attendance, attend)
            ctx.attendance[(session["id"], pid)] = attend

    def attended_sessions(pid: str) -> list[tuple[str, cp_model.IntVar | None]]:
        """Every session `pid` may be at, each with the literal that says they are — `None` when
        they are required and so always there."""
        attended: list[tuple[str, cp_model.IntVar | None]] = []
        for session in sessions:
            sid = session["id"]
            if pid in session["participants"]:
                attended.append((sid, None))
            elif (sid, pid) in ctx.attendance:
                attended.append((sid, ctx.attendance[(sid, pid)]))
        return attended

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
    # An optional participant joins the same group through an interval that is only present
    # when they attend (#463), so a clash either moves the session or leaves them out.
    participant_intervals: dict[str, list[cp_model.IntervalVar]] = {pid: [] for pid in participants}
    for session in sessions:
        for pid in session["participants"]:
            participant_intervals[pid].append(session_interval[session["id"]])
    for (sid, pid), attend in ctx.attendance.items():
        participant_intervals[pid].append(
            model.NewOptionalFixedSizeIntervalVar(
                ctx.session_start[sid], sessions_by_id[sid]["duration_min"], attend, f"maybe_{sid}_{pid}"
            )
        )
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
    # Cumulative group when chosen). A room seating fewer than the session's people is no
    # candidate on either path (#426): NoOverlap alone never compared the two.
    for session in sessions:
        resource_class = session.get("resource_class")
        if resource_class is None:
            continue
        sid = session["id"]
        headcount = len(_invited(session))
        candidates = [
            rid
            for rid in resources_by_class.get(resource_class, [])
            if resources[rid]["capacity"] >= headcount
        ]
        chosen: dict[str, cp_model.IntVar] = {}
        for rid in candidates:
            choose = model.NewBoolVar(f"choose_{sid}_{rid}")
            chosen[rid] = choose
            optional_interval = model.NewOptionalFixedSizeIntervalVar(
                ctx.session_start[sid], session["duration_min"], choose, f"opt_{sid}_{rid}"
            )
            resource_occupancy[rid].append((optional_interval, headcount))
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
            constraint.get("params", {}).get("min_gap_min", DEFAULT_MIN_GAP_MIN)
            for constraint in hard
            if constraint["type"] == "min_gap_between_sessions"
        ),
        default=0,
    )
    if min_gap > 0:
        for pid in participants:
            own = attended_sessions(pid)
            if len(own) < 2:
                continue
            padded = []
            for sid, attend in own:
                padded_minutes = sessions_by_id[sid]["duration_min"] + min_gap
                name = f"gap_{pid}_{sid}"
                padded.append(
                    model.NewFixedSizeIntervalVar(ctx.session_start[sid], padded_minutes, name)
                    if attend is None
                    else model.NewOptionalFixedSizeIntervalVar(
                        ctx.session_start[sid], padded_minutes, attend, name
                    )
                )
            model.AddNoOverlap(padded)

    # Local-calendar-day membership booleans for the hard max_per_day field only. The
    # fair_load / max_sessions_per_day soft constraints need the same kind of per-day
    # bookkeeping, but deliberately do NOT share this pass — see `_add_soft_terms`, which is
    # not even called until phase one has already succeeded (see `_solve_model`). Every one of
    # this function's variables and constraints is part of the model phase one solves against,
    # even when it stops before any objective is attached, so anything here that phase one
    # doesn't actually need is pure, unconditional bloat on the fast path (measured: adding
    # #320's soft-term machinery unconditionally was the difference between phase one solving
    # the school fixture in ~2s and occasionally timing out at its 9.5s cap on CI, despite the
    # hard-constraint model itself being unchanged from #306).
    def counted_in(bucket: cp_model.IntVar, attend: cp_model.IntVar | None, name: str):
        """What a session contributes to one of a participant's bucket counts: the bucket's own
        literal when they are required there, otherwise a literal that must be true whenever
        they both attend and the session lands in the bucket (#463). Only ever read inside a
        `<= limit` sum, so that one clause is enough — the solver is free to leave it false in
        every other case, which is exactly when the session should not count."""
        if attend is None:
            return bucket
        counted = model.NewBoolVar(name)
        model.AddBoolOr([bucket.Not(), attend.Not(), counted])
        return counted

    day_limited = {
        pid: participant["max_per_day"]
        for pid, participant in participants.items()
        if participant.get("max_per_day") is not None
    }
    hard_day_relevant_sessions = {sid for pid in day_limited for sid, _ in attended_sessions(pid)}
    if hard_day_relevant_sessions:
        boundaries = _day_boundaries(horizon_start, horizon_end_min, tz)
        day_ranges = list(pairwise(boundaries))

        day_bools: dict[str, list[cp_model.IntVar]] = {}
        for sid in hard_day_relevant_sessions:
            bools = []
            for j, (lo, hi) in enumerate(day_ranges):
                on_day = model.NewBoolVar(f"day_{sid}_{j}")
                model.Add(ctx.session_start[sid] >= lo).OnlyEnforceIf(on_day)
                model.Add(ctx.session_start[sid] < hi).OnlyEnforceIf(on_day)
                bools.append(on_day)
            model.AddExactlyOne(bools)
            day_bools[sid] = bools

        for pid, limit in day_limited.items():
            own = [(sid, attend) for sid, attend in attended_sessions(pid) if sid in day_bools]
            for j in range(len(day_ranges)):
                model.Add(
                    sum(
                        counted_in(day_bools[sid][j], attend, f"dayof_{pid}_{sid}_{j}")
                        for sid, attend in own
                    )
                    <= limit
                )

    # max_per_week (#446): the same partition by local weeks, Monday to Sunday.
    week_limited = {
        pid: participant["max_per_week"]
        for pid, participant in participants.items()
        if participant.get("max_per_week") is not None
    }
    if week_limited:
        week_ranges = list(pairwise(_week_boundaries(horizon_start, horizon_end_min, tz)))
        week_bools: dict[str, list[cp_model.IntVar]] = {}
        for sid in {sid for pid in week_limited for sid, _ in attended_sessions(pid)}:
            bools = []
            for j, (lo, hi) in enumerate(week_ranges):
                in_week = model.NewBoolVar(f"week_{sid}_{j}")
                model.Add(ctx.session_start[sid] >= lo).OnlyEnforceIf(in_week)
                model.Add(ctx.session_start[sid] < hi).OnlyEnforceIf(in_week)
                bools.append(in_week)
            model.AddExactlyOne(bools)
            week_bools[sid] = bools
        for pid, limit in week_limited.items():
            own = attended_sessions(pid)
            if not own:
                continue
            for j in range(len(week_ranges)):
                model.Add(
                    sum(
                        counted_in(week_bools[sid][j], attend, f"weekof_{pid}_{sid}_{j}")
                        for sid, attend in own
                    )
                    <= limit
                )

    return ctx


def _soft_rules(request: dict) -> list[dict]:
    """The declared soft rules, then — whenever any session has `optional_participants` —
    attendance (#463), then the job's `objective` as one more (#413): `compact` is the whole
    schedule's span, as `minimise_span` measures it, and `balanced` each person's busiest day,
    as `fair_load` does. `max_attendance` adds no rule of its own, because attendance already
    outranks every declared rule under all three objectives (`ABSENCE_PRECEDENCE`) — it is the
    objective of a job that wants nothing else shaped. A rule past the declared ones is never
    reported as a violation, since nobody declared it, but it counts in `score`."""
    declared = request.get("soft", [])
    rules = list(declared)

    optional_slots = _optional_slots(request)
    if optional_slots:
        total = sum(c["weight"] for c in declared) or 1
        rules.append(
            {"type": ABSENCE_RULE, "weight": ABSENCE_PRECEDENCE * optional_slots * total}
        )

    implicit = {"compact": "minimise_span", "balanced": "fair_load"}.get(request["objective"])
    if implicit is not None:
        weight = OBJECTIVE_TIE_BREAK * min((c["weight"] for c in declared), default=1)
        rules.append({"type": implicit, "weight": weight})
    return rules


def _add_soft_terms(ctx: _Model, request: dict) -> None:
    """Adds every soft constraint's variables, linking constraints and `ctx.soft_terms` entries
    to `ctx.model` — called only once phase one has already found a feasible schedule (see
    `_solve_model`), specifically so none of this exists yet while phase one is still running.
    None of it can affect feasibility (nothing here is a hard constraint), only the objective
    phase two attaches afterward.

    Known limit (#463): every rule below reads a participant's *required* sessions only. A
    session they might not attend does not shape their preferences — weighing a preference
    about time somebody may not even be there for would be guesswork either way."""
    horizon_start = ctx.horizon_start
    horizon_end_min = _minutes_from_datetime(parse_instant(request["horizon"]["end"]), horizon_start)
    tz = ZoneInfo(request["horizon"]["tz"])
    sessions = request["sessions"]
    sessions_by_id = ctx.sessions_by_id
    participants = {p["id"]: p for p in request["participants"]}
    soft = _soft_rules(request)
    model = ctx.model

    def own_sessions(pid: str) -> list[str]:
        return [s["id"] for s in sessions if pid in s["participants"]]

    # Attendance (#463): one term over every (session, optional participant) decision, counting
    # the ones left out. Its weight (see `_soft_rules`) puts a single absence above every
    # declared rule broken in full, so the optimising pass only trades somebody away when a
    # hard rule leaves it no choice. The attendance literals themselves live in `_build_model`,
    # since they are part of the hard model phase one solves.
    for rule, constraint in enumerate(soft):
        if constraint["type"] != ABSENCE_RULE:
            continue
        worst = len(ctx.attendance)
        absences = _magnitude_var(
            model, worst - sum(ctx.attendance.values()), 0, worst, "absences"
        )
        ctx.soft_terms.append(
            _SoftTerm(rule, ABSENCE_RULE, constraint["weight"], absences, worst)
        )

    # Local-calendar-day membership booleans for fair_load / max_sessions_per_day, built fresh
    # and scoped only to what these two soft constraints actually need — deliberately not
    # shared with the hard max_per_day pass in `_build_model` (see that function's docstring for
    # why), even though the two may cover overlapping sessions.
    fair_load_participants: set[str] = set()
    max_sessions_soft: list[tuple[int, dict, list[str]]] = []
    for rule, constraint in enumerate(soft):
        if constraint["type"] == "fair_load":
            fair_load_participants.update(_scoped_participants(constraint, participants))
        elif constraint["type"] == "max_sessions_per_day":
            scoped = _scoped_participants(constraint, participants)
            max_sessions_soft.append((rule, constraint, scoped))

    day_relevant_participants = set(fair_load_participants)
    for _, _, scoped in max_sessions_soft:
        day_relevant_participants.update(scoped)
    relevant_sessions = {sid for pid in day_relevant_participants for sid in own_sessions(pid)}

    day_bools: dict[str, list[cp_model.IntVar]] = {}
    day_ranges: list[tuple[int, int]] = []
    if relevant_sessions:
        boundaries = _day_boundaries(horizon_start, horizon_end_min, tz)
        day_ranges = list(pairwise(boundaries))
        for sid in relevant_sessions:
            bools = []
            for j, (lo, hi) in enumerate(day_ranges):
                on_day = model.NewBoolVar(f"softday_{sid}_{j}")
                model.Add(ctx.session_start[sid] >= lo).OnlyEnforceIf(on_day)
                model.Add(ctx.session_start[sid] < hi).OnlyEnforceIf(on_day)
                bools.append(on_day)
            model.AddExactlyOne(bools)
            day_bools[sid] = bools

    # fair_load (this engine's own interpretation, documented like min_gap_min: "fairness" for
    # a fixed participant→session assignment can only mean *when*, not *who* — so this
    # minimises each scoped participant's own busiest day, discouraging cramming several of
    # their sessions onto one day even when nothing else forces it).
    for rule, constraint in enumerate(soft):
        if constraint["type"] != "fair_load":
            continue
        weight = constraint["weight"]
        for pid in _scoped_participants(constraint, participants):
            own = [sid for sid in own_sessions(pid) if sid in day_bools]
            if not own:
                continue
            peak = model.NewIntVar(0, len(own), f"peak_{pid}")  # all on one day at worst
            model.AddMaxEquality(
                peak, [sum(day_bools[sid][j] for sid in own) for j in range(len(day_ranges))]
            )
            ctx.soft_terms.append(_SoftTerm(rule, "fair_load", weight, peak, len(own), pid))

    # max_sessions_per_day (soft): the same day partition, but penalising the *overage* above a
    # caller-chosen cap rather than forbidding it outright — params.max defaults to 1, the
    # common "no more than one a day" case, matching this file's own convention of small
    # solve.py-internal defaults for constraint params (see min_gap_min).
    for rule, constraint, scoped in max_sessions_soft:
        weight = constraint["weight"]
        cap = constraint.get("params", {}).get("max", DEFAULT_MAX_SESSIONS_PER_DAY)
        for pid in scoped:
            own = [sid for sid in own_sessions(pid) if sid in day_bools]
            if not own:
                continue
            overage_vars = []
            for j in range(len(day_ranges)):
                day_count = sum(day_bools[sid][j] for sid in own)
                overage = model.NewIntVar(0, len(own), f"overage_{pid}_{j}")
                model.AddMaxEquality(overage, [0, day_count - cap])
                overage_vars.append(overage)
            total_overage = _magnitude_var(
                model, sum(overage_vars), 0, len(own) * len(day_ranges), f"total_overage_{pid}"
            )
            worst = max(len(own) - cap, 0)  # every one of their sessions on a single day
            ctx.soft_terms.append(
                _SoftTerm(rule, "max_sessions_per_day", weight, total_overage, worst, pid)
            )

    # compactness (this engine's own interpretation: how tightly one participant's *own*
    # sessions cluster together — distinct from minimise_span's whole-schedule reading below).
    for rule, constraint in enumerate(soft):
        if constraint["type"] != "compactness":
            continue
        weight = constraint["weight"]
        for pid in _scoped_participants(constraint, participants):
            own = own_sessions(pid)
            if len(own) < 2:
                continue
            max_end = model.NewIntVar(0, horizon_end_min, f"cmax_{pid}")
            min_start = model.NewIntVar(0, horizon_end_min, f"cmin_{pid}")
            model.AddMaxEquality(
                max_end, [ctx.session_start[sid] + sessions_by_id[sid]["duration_min"] for sid in own]
            )
            model.AddMinEquality(min_start, [ctx.session_start[sid] for sid in own])
            span = _magnitude_var(model, max_end - min_start, 0, horizon_end_min, f"cspan_{pid}")
            ctx.soft_terms.append(
                _SoftTerm(rule, "compactness", weight, span, horizon_end_min, pid)
            )

    # minimise_span: the whole schedule's own span (or a named subset of sessions via
    # applies_to), not any one participant's — the schedule-wide sibling of compactness above.
    for rule, constraint in enumerate(soft):
        if constraint["type"] != "minimise_span":
            continue
        weight = constraint["weight"]
        applies_to = constraint.get("applies_to")
        scoped_sessions = [sid for sid in applies_to if sid in sessions_by_id] if applies_to else list(
            sessions_by_id.keys()
        )
        if not scoped_sessions:
            continue
        max_end = model.NewIntVar(0, horizon_end_min, "span_max")
        min_start = model.NewIntVar(0, horizon_end_min, "span_min")
        model.AddMaxEquality(
            max_end,
            [ctx.session_start[sid] + sessions_by_id[sid]["duration_min"] for sid in scoped_sessions],
        )
        model.AddMinEquality(min_start, [ctx.session_start[sid] for sid in scoped_sessions])
        span = _magnitude_var(model, max_end - min_start, 0, horizon_end_min, "span")
        ctx.soft_terms.append(_SoftTerm(rule, "minimise_span", weight, span, horizon_end_min))

    # preferred_time_of_day (this engine's own interpretation: only a participant's declared
    # *avoid* preferences (negative score) are enforced as a real, countable violation. A
    # positive preference still steers the search — it costs nothing extra to leave its overlap
    # unconstrained and let the optimiser prefer lower-penalty regions of the domain — but
    # scoring *how much* a preference was honoured, versus simply avoided, is a follow-up: it
    # needs float-valued scores to reach the objective, and this file's other soft terms are
    # all clean integers by construction. Counting avoid-violations needs no such conversion.)
    for rule, constraint in enumerate(soft):
        if constraint["type"] != "preferred_time_of_day":
            continue
        weight = constraint["weight"]
        for pid in _scoped_participants(constraint, participants):
            participant = participants[pid]
            avoid = [p for p in participant.get("preferences", []) if p["score"] < 0]
            own = own_sessions(pid)
            if not avoid or not own:
                continue
            violated: list[cp_model.IntVar] = []
            for sid in own:
                duration = sessions_by_id[sid]["duration_min"]
                start_var = ctx.session_start[sid]
                for k, preference in enumerate(avoid):
                    window = preference["interval"]
                    w_lo = _minutes_from_instant(window["start"], horizon_start)
                    w_hi = _minutes_from_instant(window["end"], horizon_start)
                    before = model.NewBoolVar(f"before_{sid}_{pid}_{k}")
                    after = model.NewBoolVar(f"after_{sid}_{pid}_{k}")
                    model.Add(start_var + duration <= w_lo).OnlyEnforceIf(before)
                    model.Add(start_var >= w_hi).OnlyEnforceIf(after)
                    overlap = model.NewBoolVar(f"avoid_{sid}_{pid}_{k}")
                    model.AddBoolOr([before, after, overlap])
                    model.Add(start_var + duration > w_lo).OnlyEnforceIf(overlap)
                    model.Add(start_var < w_hi).OnlyEnforceIf(overlap)
                    violated.append(overlap)
            count = _magnitude_var(model, sum(violated), 0, len(violated), f"avoid_count_{pid}")
            ctx.soft_terms.append(
                _SoftTerm(rule, "preferred_time_of_day", weight, count, len(violated), pid)
            )


def _rule_worst(terms: list[_SoftTerm]) -> dict[int, int]:
    """Each rule's worst case: the sum of its subjects' `worst`."""
    worst: dict[int, int] = {}
    for term in terms:
        worst[term.rule] = worst.get(term.rule, 0) + term.worst
    return worst


def _penalty(term: _SoftTerm, magnitude: int, rule_worst: dict[int, int]) -> float:
    """`weight × magnitude` as a share of the rule's worst case (see `OBJECTIVE_SCALE`). A rule
    whose worst case is 0 can't be broken, so it costs nothing."""
    worst = rule_worst[term.rule]
    return term.weight * magnitude / worst if worst else 0.0


def _set_objective(ctx: _Model) -> None:
    rule_worst = _rule_worst(ctx.soft_terms)
    ctx.model.Minimize(
        sum(
            max(1, round(term.weight * OBJECTIVE_SCALE / rule_worst[term.rule]))
            * term.magnitude_var
            for term in ctx.soft_terms
            if rule_worst[term.rule]
        )
    )


def _new_solver(max_time_in_seconds: float, stop_after_first_solution: bool) -> cp_model.CpSolver:
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max_time_in_seconds
    solver.parameters.stop_after_first_solution = stop_after_first_solution
    # Running the portfolio search single-threaded (the default if this is left unset in some
    # environments) was the difference between the school fixture solving in ~2s and timing out
    # at the cap — but overshooting the other way isn't free either: GitHub-hosted runners
    # currently give 4 vCPUs, and asking for 8 workers on 4 cores means oversubscription, which
    # showed up as this exact benchmark's timing becoming considerably more variable run to run
    # (not just slower) once the workload got heavier with #320's soft-constraint machinery.
    # Matching the actual core count is what the CP-SAT docs recommend when it's known.
    solver.parameters.num_search_workers = SEARCH_WORKERS
    return solver


def _solve_phase_one(ctx: _Model) -> tuple[cp_model.CpSolver, cp_model.CpSolverStatus, float]:
    """The first feasible schedule, and the wall time it took in total.

    With nothing optional this is one satisfaction-only solve. With `optional_participants`
    (#463) it is up to two, each getting half the cap so phase one stays inside
    `MAX_SOLVE_SECONDS` either way: the first *assumes* `full_attendance`, so a schedule with
    everybody is what comes back whenever one exists; only if that is refused — or runs out of
    time — is the assumption retracted and leaving somebody out considered at all. A CP-SAT
    assumption is the one thing here that can be taken back: constraints only ever accumulate
    on a model, and phase two needs this model without the assumption."""
    if ctx.full_attendance is None:
        solver = _new_solver(MAX_SOLVE_SECONDS, stop_after_first_solution=True)
        return solver, solver.Solve(ctx.model), solver.WallTime()

    budget = MAX_SOLVE_SECONDS / 2
    ctx.model.ClearAssumptions()
    ctx.model.AddAssumptions([ctx.full_attendance])
    everybody = _new_solver(budget, stop_after_first_solution=True)
    status = everybody.Solve(ctx.model)
    ctx.model.ClearAssumptions()
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return everybody, status, everybody.WallTime()

    # No schedule has everybody (or none was found in time). Now the attendance literals are
    # free, and phase two's absence rule decides how few people to leave out.
    solver = _new_solver(budget, stop_after_first_solution=True)
    return solver, solver.Solve(ctx.model), everybody.WallTime() + solver.WallTime()


def _solve_model(
    ctx: _Model, request: dict, optimizing: bool
) -> tuple[cp_model.CpSolver, cp_model.CpSolverStatus]:
    # With nothing to optimise, stopping at the first feasible solution is strictly correct and
    # faster (#306's unchanged fast path) — no second phase needed. When there IS something to
    # optimise, phase one still solves the exact same hard-constraint-only model (none of
    # #320's soft-term machinery exists yet — see `_add_soft_terms`), under this same
    # proven-safe cap: it stays the fast, "first feasible" phase regardless, matching NFR-4's
    # 10s guarantee on its own.
    fast_solver, fast_status, fast_wall = _solve_phase_one(ctx)
    if fast_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        ctx.first_feasible_seconds = fast_wall
    if not optimizing or fast_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return fast_solver, fast_status

    # Only now — after phase one has already found a feasible schedule against the lean,
    # hard-constraint-only model — do the soft constraints' variables and constraints get added.
    # Enabling an objective measurably changes CP-SAT's search strategy — observed on CI: the
    # same model that finds a first feasible solution in ~2s locally can spend several times
    # that on a shared runner, with no fixed ratio to plan around. So phase two isn't a fixed
    # slice — it gets whatever of the shared total phase one didn't spend, measured from phase
    # one's own reported wall time, which is what keeps the combined total bounded on any
    # hardware rather than just on the one this was tuned against.
    remaining = MAX_OPTIMIZING_TOTAL_SECONDS - fast_wall
    if remaining < MIN_OPTIMIZE_SECONDS:
        return fast_solver, fast_status

    # Seeding the optimising pass with the fast pass's already-proven-feasible assignment means
    # the worst case is never "no answer" — CP-SAT accepts a fully specified,
    # constraint-satisfying hint as an immediate incumbent, so a second pass that can't improve
    # on it within its own budget still returns it.
    ctx.model.ClearHints()
    for var in ctx.session_start.values():
        ctx.model.AddHint(var, fast_solver.Value(var))
    for choices in ctx.resource_choice.values():
        for choice_var in choices.values():
            ctx.model.AddHint(choice_var, fast_solver.Value(choice_var))
    for attend in ctx.attendance.values():
        ctx.model.AddHint(attend, fast_solver.Value(attend))

    _add_soft_terms(ctx, request)
    _set_objective(ctx)

    optimizing_solver = _new_solver(remaining, stop_after_first_solution=False)
    optimizing_status = optimizing_solver.Solve(ctx.model)
    ctx.optimise_seconds = optimizing_solver.WallTime()
    if optimizing_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        ctx.soft_terms_evaluated = True
        return optimizing_solver, optimizing_status

    # Falling back to phase one's own solver and solution: it never saw the soft-term variables
    # `_add_soft_terms` just added, so it has no recorded value for any of them — reporting them
    # would either crash `_explanation` or read garbage. The honest thing for this fallback
    # schedule is "soft constraints weren't evaluated", not invented numbers.
    ctx.soft_terms.clear()
    return fast_solver, fast_status


#: `Explanation.most_valuable_relaxation` for the soft rule costing the schedule most (#402):
#: plain language, since the contract promises it. The solver knows only keys, so it names the
#: rule and never a person; a client names people from `binding_participant_id`.
RELAXATION_ADVICE = {
    "compactness": (
        "Letting each person's sessions sit further apart would help this schedule most."
    ),
    "minimise_span": "Letting the schedule run over a longer stretch would help it most.",
    "max_sessions_per_day": (
        "Allowing more sessions per person in one day would help this schedule most."
    ),
    "fair_load": (
        "Letting some people have more sessions on their busiest day would help this schedule most."
    ),
    "preferred_time_of_day": (
        "Letting some sessions fall in times people asked to avoid would help this schedule most."
    ),
}

#: Somebody left out (#463) outranks every declared preference by construction
#: (`ABSENCE_PRECEDENCE`), so whenever a schedule has an absence that is the advice to give,
#: whatever the soft rules cost. Who was left out is on each `Assignment.absent`; this sentence
#: never names anyone, as `RELAXATION_ADVICE` never does.
ABSENCE_ADVICE = "Freeing up time for the people this schedule leaves out would let everyone come."


def _absent_by_session(solver: cp_model.CpSolver, ctx: _Model) -> dict[str, list[str]]:
    """Each session's optional participants this solution leaves out, sorted (#463). The
    attendance literals come from `_build_model`, so phase one's own solver can read them too —
    which is what makes this work on the fallback path, where no soft term was ever valued."""
    absent: dict[str, list[str]] = {}
    for (sid, pid), attend in ctx.attendance.items():
        if not solver.Value(attend):
            absent.setdefault(sid, []).append(pid)
    for pids in absent.values():
        pids.sort()
    return absent


def _explanation(request: dict, solver: cp_model.CpSolver, ctx: _Model) -> dict:
    absences = sum(len(pids) for pids in _absent_by_session(solver, ctx).values())
    violations = []
    rule_worst = _rule_worst(ctx.soft_terms)
    declared_rules = len(request.get("soft", []))
    for term in ctx.soft_terms:
        if term.rule >= declared_rules:  # the objective's own rule (see `_soft_rules`)
            continue
        magnitude = solver.Value(term.magnitude_var)
        entry = {
            "constraint_type": term.constraint_type,
            "magnitude": magnitude,
            "penalty": _penalty(term, magnitude, rule_worst),
        }
        if term.subject_id is not None:
            entry["subject_id"] = term.subject_id
        violations.append(entry)

    declared_types = {c["type"] for c in request.get("soft", [])}

    if declared_types and not ctx.soft_terms_evaluated:
        # Declared, but the optimising pass never produced values for them this time (it either
        # wasn't attempted or fell back) — reporting zeros here would falsely claim they were
        # satisfied. No violations to show; the message says why rather than inventing numbers.
        return {
            "violations": [],
            "most_valuable_relaxation": (
                ABSENCE_ADVICE
                if absences
                else (
                    "There wasn't time to weigh the preferences for this schedule. "
                    "Making it again may do better."
                )
            ),
        }

    # Every declared soft constraint is represented even when fully satisfied — otherwise a
    # caller can't tell "declared and satisfied" from "declared and silently ignored". This
    # only fires for a type with literally no applicable subject (e.g. every scoped
    # participant had under two sessions for `compactness`) — a per-subject term that came out
    # zero is still its own entry above, not folded into this generic fallback.
    represented_types = {v["constraint_type"] for v in violations}
    for constraint_type in declared_types - represented_types:
        violations.append({"constraint_type": constraint_type, "magnitude": 0, "penalty": 0})

    violations.sort(key=lambda v: -v["penalty"])

    # The rule to loosen is the one costing most in all, not the one with the single costliest
    # subject: a rule over one subject (`minimise_span`) would otherwise always outrank one
    # spread over many. Its costliest subject is the binding participant.
    cost_by_type: dict[str, float] = {}
    for violation in violations:
        cost_by_type[violation["constraint_type"]] = (
            cost_by_type.get(violation["constraint_type"], 0) + violation["penalty"]
        )
    top_type = max(cost_by_type, key=cost_by_type.__getitem__, default=None)

    binding_participant_id = None
    if top_type is not None and cost_by_type[top_type] > 0:
        top = next(v for v in violations if v["constraint_type"] == top_type)
        binding_participant_id = top.get("subject_id")
        most_valuable_relaxation = ABSENCE_ADVICE if absences else RELAXATION_ADVICE[top_type]
    elif absences:
        most_valuable_relaxation = ABSENCE_ADVICE
    elif declared_types:
        most_valuable_relaxation = "Every preference was met in full."
    else:
        most_valuable_relaxation = "No preferences were given to weigh."

    explanation = {"violations": violations, "most_valuable_relaxation": most_valuable_relaxation}
    if binding_participant_id is not None:
        explanation["binding_participant_id"] = binding_participant_id
    return explanation


def _score(solver: cp_model.CpSolver, ctx: _Model) -> float:
    """−(every rule's cost, the objective's included): 0 when nothing is given up, and higher
    is better, so ranks follow it."""
    rule_worst = _rule_worst(ctx.soft_terms)
    cost = sum(
        _penalty(term, solver.Value(term.magnitude_var), rule_worst) for term in ctx.soft_terms
    )
    return -cost if cost else 0


def _solution(request: dict, solver: cp_model.CpSolver, ctx: _Model) -> dict:
    """One `Solution` read off `solver`, without its rank."""
    absent_by_session = _absent_by_session(solver, ctx)
    assignments: list[dict] = []
    for sid, start_var in ctx.session_start.items():
        start_min = solver.Value(start_var)
        end_min = start_min + ctx.sessions_by_id[sid]["duration_min"]

        assignment = {
            "session_id": sid,
            "start": _instant_from_minutes(start_min, ctx.horizon_start),
            "end": _instant_from_minutes(end_min, ctx.horizon_start),
        }
        absent = absent_by_session.get(sid)
        if absent:
            assignment["absent"] = absent
        chosen = ctx.resource_choice.get(sid)
        if chosen is not None:
            for rid, choose in chosen.items():
                if solver.Value(choose):
                    assignment["resource_id"] = rid
                    break
        assignments.append(assignment)

    assignments.sort(key=lambda a: a["start"])
    return {
        "score": _score(solver, ctx),
        "assignments": assignments,
        "explanation": _explanation(request, solver, ctx),
    }


def _alternatives(
    ctx: _Model, request: dict, previous: cp_model.CpSolver, optimizing: bool
) -> list[dict]:
    """Up to `ALTERNATIVES` more schedules (#413). Each keeps every hard rule and moves at least
    `ALTERNATIVE_MOVED_SHARE` of the movable sessions to a different local day than every
    earlier one; the constraints accumulate on the model, so rank 3 differs from both. Each is
    optimised as rank 1 was, within `ALTERNATIVE_SECONDS`. The first that can't be found ends
    the search, since a later one could only be harder to find."""
    if optimizing and not ctx.soft_terms_evaluated:
        return []  # rank 1's own penalties weren't weighed, so no alternative could be ranked
    movable = [sid for sid, session in ctx.sessions_by_id.items() if "fixed_at" not in session]
    if not movable:
        return []
    needed = max(1, math.ceil(ALTERNATIVE_MOVED_SHARE * len(movable)))
    horizon_end_min = _minutes_from_instant(request["horizon"]["end"], ctx.horizon_start)
    boundaries = _day_boundaries(
        ctx.horizon_start, horizon_end_min, ZoneInfo(request["horizon"]["tz"])
    )

    found: list[dict] = []
    for n in range(ALTERNATIVES):
        moved: list[cp_model.IntVar] = []
        for sid in movable:
            start_var = ctx.session_start[sid]
            day = bisect_right(boundaries, previous.Value(start_var)) - 1
            earlier = ctx.model.NewBoolVar(f"alt{n}_earlier_{sid}")
            later = ctx.model.NewBoolVar(f"alt{n}_later_{sid}")
            ctx.model.Add(start_var < boundaries[day]).OnlyEnforceIf(earlier)
            ctx.model.Add(start_var >= boundaries[day + 1]).OnlyEnforceIf(later)
            moved += [earlier, later]
        ctx.model.Add(sum(moved) >= needed)

        solver = _new_solver(ALTERNATIVE_SECONDS, stop_after_first_solution=not optimizing)
        if solver.Solve(ctx.model) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            break
        found.append(_solution(request, solver, ctx))
        previous = solver
    return found


def _result_from_solution(
    request: dict,
    solver: cp_model.CpSolver,
    status: cp_model.CpSolverStatus,
    ctx: _Model,
    job_id: str,
    optimizing: bool,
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

    alternatives_started = time.perf_counter()
    alternatives = _alternatives(ctx, request, solver, optimizing)
    ctx.alternatives_seconds = time.perf_counter() - alternatives_started
    solutions = [_solution(request, solver, ctx), *alternatives]
    # Stable, so on a tie the schedule found first keeps the higher rank.
    solutions.sort(key=lambda solution: -solution["score"])
    return {
        "job_id": job_id,
        "status": "succeeded",
        "progress": 1.0,
        "solver_version": solver_version(),
        "solutions": [
            {"rank": rank, **solution} for rank, solution in enumerate(solutions, start=1)
        ],
    }


def _unseated(request: dict) -> list[str]:
    """Sessions no room of their class can seat (#426), refused before solving with a reason
    rather than a bare "infeasible". `/validate` has no conflict code for this yet — a new one
    is a contract change — so Check passes it and the job says why."""
    largest: dict[str, int] = {}
    for resource in request.get("resources", []):
        largest[resource["class"]] = max(largest.get(resource["class"], 0), resource["capacity"])
    reasons = []
    for session in request["sessions"]:
        resource_class = session.get("resource_class")
        # Everyone invited, optional people included (#463): a room has to hold whoever turns
        # up, and the solver decides attendance long after a room is ruled out.
        headcount = len(_invited(session))
        if resource_class is not None and headcount > largest[resource_class]:
            reasons.append(
                f"Session {session['id']} has {headcount} people, but the largest room of "
                f"class '{resource_class}' seats {largest[resource_class]}"
            )
    return reasons


def _log_timings(request: dict, result: dict, started: float, ctx: _Model | None) -> None:
    first = ctx and ctx.first_feasible_seconds
    logger.info(
        "solve job=%s status=%s solver_version=%s sessions=%d participants=%d"
        " first_feasible_s=%s optimise_s=%.2f alternatives_s=%.2f total_s=%.2f"
        " workers=%d os_cpus=%d",
        result["job_id"],
        result["status"],
        result["solver_version"],
        len(request["sessions"]),
        len(request["participants"]),
        "none" if first is None else f"{first:.2f}",
        ctx.optimise_seconds if ctx else 0.0,
        ctx.alternatives_seconds if ctx else 0.0,
        time.perf_counter() - started,
        SEARCH_WORKERS,
        os.cpu_count() or 0,
    )


def solve(request: dict) -> dict:
    """Return a SolveResult body. Synchronous here; the async job queue is Dev B's own P4 work."""
    started = time.perf_counter()
    job_id = str(uuid.uuid4())
    verdict = validate(request)
    reasons = [conflict["message"] for conflict in verdict["conflicts"]]
    if verdict["feasible"]:
        reasons = _unseated(request)
    if reasons:
        refused = {
            "job_id": job_id,
            "status": "infeasible",
            "progress": 1.0,
            "solver_version": solver_version(),
            "solutions": [],
            "error": "; ".join(reasons),
        }
        _log_timings(request, refused, started, None)
        return refused

    ctx = _build_model(request)
    optimizing = bool(_soft_rules(request))
    solver, status = _solve_model(ctx, request, optimizing=optimizing)
    result = _result_from_solution(request, solver, status, ctx, job_id, optimizing)
    _log_timings(request, result, started, ctx)
    return result
