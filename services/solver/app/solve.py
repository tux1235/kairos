"""P0 placement stub.

**This is not the solver.** The OR-Tools CP-SAT model — hard and soft constraints, objective
functions, ranked solutions, real explanations — is P4 (SSD §10). What lives here is the
smallest thing that makes the seam real: a greedy first-fit placer that honours participant
busy time and resource occupancy, so the API, the contract and the job lifecycle can be
exercised end to end before the model exists.

It deliberately does **not** pretend to optimise. `score` is a compactness measure, the
explanation names the greedy strategy, and `soft` constraints are reported as unevaluated
rather than silently ignored.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from .contract import solver_version
from .validate import parse_instant, validate

SLOT_MINUTES = 15


def _overlaps(start: datetime, end: datetime, busy: list[dict]) -> bool:
    return any(
        start < parse_instant(window["end"]) and end > parse_instant(window["start"])
        for window in busy
    )


def _min_gap(request: dict) -> timedelta:
    """The gap a participant must get between two of their own sessions."""
    minutes = max(
        (
            constraint.get("params", {}).get("min_gap_min", 0)
            for constraint in request.get("hard", [])
            if constraint["type"] == "min_gap_between_sessions"
        ),
        default=0,
    )
    return timedelta(minutes=minutes)


def _local_date(instant: datetime, tz: ZoneInfo) -> date:
    """The calendar day a participant would call this. 'Per day' is always a local notion —
    bucketing by UTC day would split an evening session onto the wrong side of midnight."""
    return instant.astimezone(tz).date()


def _participant_can_take(
    participant_id: str,
    start: datetime,
    end: datetime,
    busy_by_participant: dict[str, list[dict]],
    placed_by_participant: dict[str, list[tuple[datetime, datetime]]],
    min_gap: timedelta,
    max_per_day: dict[str, int],
    tz: ZoneInfo,
) -> bool:
    """Every hard rule this engine claims to enforce, checked for one participant and one slot."""
    if _overlaps(start, end, busy_by_participant[participant_id]):
        return False

    own = placed_by_participant[participant_id]

    # min_gap_between_sessions: no session of theirs may start or end within the gap.
    if min_gap and any(
        start < other_end + min_gap and end + min_gap > other_start for other_start, other_end in own
    ):
        return False

    # max_per_day, counted in the horizon's local calendar.
    limit = max_per_day.get(participant_id)
    if limit is not None:
        day = _local_date(start, tz)
        if sum(1 for other_start, _ in own if _local_date(other_start, tz) == day) >= limit:
            return False

    return True


def solve(request: dict) -> dict:
    """Return a SolveResult body. Synchronous here; P4 moves it behind the job queue (NFR-4)."""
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

    horizon_start = parse_instant(request["horizon"]["start"])
    horizon_end = parse_instant(request["horizon"]["end"])

    tz = ZoneInfo(request["horizon"]["tz"])
    min_gap = _min_gap(request)
    max_per_day = {
        participant["id"]: participant["max_per_day"]
        for participant in request["participants"]
        if "max_per_day" in participant
    }

    # Mutable occupancy that grows as sessions are placed.
    busy_by_participant: dict[str, list[dict]] = {
        participant["id"]: list(participant.get("busy", []))
        for participant in request["participants"]
    }
    # Sessions this run has placed, tracked separately from externally declared busy time: the
    # gap and per-day rules apply between a participant's own sessions, not to their commitments.
    placed_by_participant: dict[str, list[tuple[datetime, datetime]]] = {
        participant["id"]: [] for participant in request["participants"]
    }
    busy_by_resource: dict[str, list[dict]] = {
        resource["id"]: list(resource.get("busy", [])) for resource in request.get("resources", [])
    }
    resources_by_class: dict[str, list[str]] = {}
    for resource in request.get("resources", []):
        resources_by_class.setdefault(resource["class"], []).append(resource["id"])

    assignments: list[dict] = []
    unplaced: list[str] = []

    # Longest first: the usual greedy heuristic, and the one whose weaknesses P4 must beat.
    for session in sorted(request["sessions"], key=lambda s: -s["duration_min"]):
        duration = timedelta(minutes=session["duration_min"])
        window_start = horizon_start
        window_end = horizon_end
        if (window := session.get("window")) is not None:
            window_start = max(window_start, parse_instant(window["start"]))
            window_end = min(window_end, parse_instant(window["end"]))

        candidates = resources_by_class.get(session.get("resource_class"), [None])
        placed = False
        cursor = window_start

        while cursor + duration <= window_end and not placed:
            end = cursor + duration
            people_free = all(
                _participant_can_take(
                    participant_id,
                    cursor,
                    end,
                    busy_by_participant,
                    placed_by_participant,
                    min_gap,
                    max_per_day,
                    tz,
                )
                for participant_id in session["participants"]
            )
            if people_free:
                for resource_id in candidates:
                    if resource_id is not None and _overlaps(
                        cursor, end, busy_by_resource[resource_id]
                    ):
                        continue

                    interval = {
                        "start": cursor.isoformat().replace("+00:00", "Z"),
                        "end": end.isoformat().replace("+00:00", "Z"),
                    }
                    assignment = {"session_id": session["id"], **interval}
                    if resource_id is not None:
                        assignment["resource_id"] = resource_id
                        busy_by_resource[resource_id].append(interval)
                    for participant_id in session["participants"]:
                        busy_by_participant[participant_id].append(interval)
                        placed_by_participant[participant_id].append((cursor, end))

                    assignments.append(assignment)
                    placed = True
                    break

            cursor += timedelta(minutes=SLOT_MINUTES)

        if not placed:
            unplaced.append(session["id"])

    if unplaced:
        return {
            "job_id": job_id,
            "status": "infeasible",
            "progress": 1.0,
            "solver_version": solver_version(),
            "solutions": [],
            "error": f"Greedy placement could not place: {', '.join(unplaced)}",
        }

    span_minutes = (
        max(parse_instant(a["end"]) for a in assignments)
        - min(parse_instant(a["start"]) for a in assignments)
    ).total_seconds() / 60

    return {
        "job_id": job_id,
        "status": "succeeded",
        "progress": 1.0,
        "solver_version": solver_version(),
        "solutions": [
            {
                "rank": 1,
                "score": -span_minutes,
                "assignments": sorted(assignments, key=lambda a: a["start"]),
                "explanation": {
                    # Soft constraints are declared unevaluated rather than reported as satisfied.
                    # Claiming a greedy stub honoured them would be the exact silent-failure mode
                    # the contract exists to prevent.
                    "violations": [
                        {
                            "constraint_type": constraint["type"],
                            "magnitude": 0,
                            "penalty": 0,
                        }
                        for constraint in request.get("soft", [])
                    ],
                    "most_valuable_relaxation": (
                        "P0 stub: sessions were placed greedily, longest first, at the earliest "
                        "slot where every participant and the resource were free. No soft "
                        "constraint was optimised — the CP-SAT model arrives in P4."
                    ),
                },
            }
        ],
    }
