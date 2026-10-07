"""Fast, synchronous feasibility checking — ``POST /validate`` (SSD §6.5).

The governing rule: anything the solver cannot express must fail loudly here, rather than
producing a schedule that quietly ignores a rule. Every check below returns a conflict code
from the closed ``Conflict.code`` enum in the contract.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from .contract import schema_errors


def parse_instant(value: str) -> datetime:
    """Parse an RFC 3339 UTC instant. The schema has already rejected naive local times.

    Always returns an aware datetime: comparing an aware and a naive datetime raises, which is
    the behaviour we want if a naive value ever gets this far.
    """
    return datetime.fromisoformat(value)  # Python 3.11+ accepts the 'Z' suffix directly.


#: Hard constraints this engine actually enforces. As of #306's CP-SAT model this is the full
#: `HardConstraintType` enum — kept as an explicit set (not "anything the schema allows") so
#: that if the contract's enum ever grows a 6th value, it fails loudly here rather than being
#: silently accepted by a solver that doesn't yet know how to express it (SSD §6.5).
ENFORCED_HARD_CONSTRAINTS = frozenset(
    {
        "no_double_booking",
        "resource_capacity",
        "session_window",
        "min_gap_between_sessions",
        "opening_hours",
    }
)


def _conflict(code: str, message: str, subject_id: str | None = None) -> dict:
    conflict = {"code": code, "message": message}
    if subject_id is not None:
        conflict["subject_id"] = subject_id
    return conflict


def _free_minutes(busy: list[dict], start: datetime, end: datetime) -> float:
    """Minutes inside [start, end) not covered by ``busy``, which may overlap itself."""
    windows = sorted(
        (max(start, parse_instant(b["start"])), min(end, parse_instant(b["end"]))) for b in busy
    )
    covered = timedelta()
    cursor = start
    for busy_start, busy_end in windows:
        if busy_end <= cursor:
            continue
        covered += busy_end - max(busy_start, cursor)
        cursor = max(cursor, busy_end)
    return ((end - start) - covered).total_seconds() / 60


def _weeks_touched(start: datetime, end: datetime, tz: ZoneInfo) -> int:
    """Monday-to-Sunday weeks in ``tz`` that [start, end) touches, a cut week counting whole."""
    first = start.astimezone(tz).date()
    last = (end - timedelta(microseconds=1)).astimezone(tz).date()
    return (last - (first - timedelta(days=first.weekday()))).days // 7 + 1


def _classify_schema_error(path: str) -> str:
    """A rejected constraint `type` is the 'solver cannot express this' case, not a typo."""
    is_constraint = path.startswith(("hard/", "soft/"))
    return "unknown_constraint" if is_constraint and path.endswith("/type") else "schema_invalid"


def validate(request: object) -> dict:
    """Return a ValidateResult. Schema failure short-circuits; it makes every other check moot."""
    errors = schema_errors(request)
    if errors:
        return {
            "feasible": False,
            "conflicts": [
                _conflict(_classify_schema_error(path), f"{path}: {message}")
                for path, message in errors
            ],
        }

    assert isinstance(request, dict)
    conflicts: list[dict] = []

    horizon_start = parse_instant(request["horizon"]["start"])
    horizon_end = parse_instant(request["horizon"]["end"])
    if horizon_end <= horizon_start:
        conflicts.append(
            _conflict("session_outside_horizon", "Horizon ends before it starts")
        )
        return {"feasible": False, "conflicts": conflicts}

    horizon_minutes = (horizon_end - horizon_start).total_seconds() / 60
    participants = {p["id"]: p for p in request["participants"]}
    resource_classes = {r["class"] for r in request.get("resources", [])}

    for index, constraint in enumerate(request.get("hard", [])):
        # The schema types opening_hours' params (#361) but cannot compare start with end, and
        # an inverted window closes every day, so the solve would only say "infeasible".
        if constraint["type"] == "opening_hours":
            params = constraint["params"]
            if params["end"] <= params["start"]:  # zero-padded HH:MM compares as a string
                conflicts.append(
                    _conflict(
                        "schema_invalid",
                        f"hard/{index}/params: end ({params['end']}) must be after start "
                        f"({params['start']}); an opening window cannot cross midnight",
                    )
                )
        if constraint["type"] not in ENFORCED_HARD_CONSTRAINTS:
            conflicts.append(
                _conflict(
                    "unknown_constraint",
                    f"This solver version cannot enforce the hard constraint "
                    f"'{constraint['type']}'. It is part of the contract but arrives with the "
                    f"CP-SAT model in P4. Remove it rather than have it silently ignored.",
                )
            )

    for session in request["sessions"]:
        duration = session["duration_min"]

        if duration > horizon_minutes:
            conflicts.append(
                _conflict(
                    "session_outside_horizon",
                    f"Session lasts {duration}min but the horizon is only {horizon_minutes:.0f}min",
                    session["id"],
                )
            )

        window = session.get("window")
        if window is not None:
            window_start = parse_instant(window["start"])
            window_end = parse_instant(window["end"])
            if (window_end - window_start).total_seconds() / 60 < duration:
                conflicts.append(
                    _conflict(
                        "session_window_too_short",
                        f"Session {session['id']} does not fit inside its own window",
                        session["id"],
                    )
                )
            if window_start < horizon_start or window_end > horizon_end:
                conflicts.append(
                    _conflict(
                        "session_outside_horizon",
                        f"Session {session['id']} has a window outside the horizon",
                        session["id"],
                    )
                )

        fixed_at = session.get("fixed_at")
        if fixed_at is not None:
            fixed_start = parse_instant(fixed_at)
            fixed_end = fixed_start + timedelta(minutes=duration)
            if fixed_start < horizon_start or fixed_end > horizon_end:
                conflicts.append(
                    _conflict(
                        "session_outside_horizon",
                        f"Session {session['id']}'s fixed_at does not fit inside the horizon",
                        session["id"],
                    )
                )
            if window is not None and (fixed_start < window_start or fixed_end > window_end):
                conflicts.append(
                    _conflict(
                        "session_outside_horizon",
                        f"Session {session['id']}'s fixed_at falls outside its own window",
                        session["id"],
                    )
                )

        for participant_id in session["participants"]:
            if participant_id not in participants:
                conflicts.append(
                    _conflict(
                        "unknown_participant",
                        f"Session {session['id']} requires unknown participant {participant_id}",
                        participant_id,
                    )
                )

        # optional_participants (#463). The schema cannot compare the two keys, and somebody
        # both required and optional for one session has no meaning the solver could pick —
        # it would silently treat them as required and the caller would never know.
        for participant_id in session.get("optional_participants", []):
            if participant_id not in participants:
                conflicts.append(
                    _conflict(
                        "unknown_participant",
                        f"Session {session['id']} invites unknown participant {participant_id}",
                        participant_id,
                    )
                )
            elif participant_id in session["participants"]:
                conflicts.append(
                    _conflict(
                        "schema_invalid",
                        f"Session {session['id']} lists {participant_id} as both required and "
                        f"optional; pick one",
                        participant_id,
                    )
                )

        resource_class = session.get("resource_class")
        if resource_class is not None and resource_class not in resource_classes:
            conflicts.append(
                _conflict(
                    "unknown_resource",
                    f"No resource of class '{resource_class}' was supplied",
                    session["id"],
                )
            )

    # max_per_week (#446): more sessions than the limit allows in every week touched can't fit.
    weeks = _weeks_touched(horizon_start, horizon_end, ZoneInfo(request["horizon"]["tz"]))
    for participant in request["participants"]:
        limit = participant.get("max_per_week")
        count = sum(participant["id"] in s["participants"] for s in request["sessions"])
        if limit is not None and count > limit * weeks:
            conflicts.append(
                _conflict(
                    "participant_over_limit",
                    f"Participant {participant['id']} has {count} sessions, but at most {limit} "
                    f"a week fits only {limit * weeks} into {weeks} week(s)",
                    participant["id"],
                )
            )

    # Both limit checks read a participant's *required* sessions only. Somebody who is merely
    # invited (#463) can always be left out, so being fully busy or over their weekly limit on
    # optional sessions alone is not a reason to refuse the job — it is a reason to drop them,
    # which is the solver's decision, not this function's.
    for participant in request["participants"]:
        required_minutes = max(
            (
                session["duration_min"]
                for session in request["sessions"]
                if participant["id"] in session["participants"]
            ),
            default=0,
        )
        if required_minutes == 0:
            continue
        if _free_minutes(participant.get("busy", []), horizon_start, horizon_end) < required_minutes:
            conflicts.append(
                _conflict(
                    "participant_fully_busy",
                    f"Participant {participant['id']} has no free window long enough",
                    participant["id"],
                )
            )

    return {"feasible": not conflicts, "conflicts": conflicts}
