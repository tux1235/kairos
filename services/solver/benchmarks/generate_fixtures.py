"""Generates the synthetic benchmark fixtures SSD §5.2 (D-1) and §7.3 name explicitly:
a 200-student school exam week and a 6-coach club term timetable. Both are P4 prep (SSD
roadmap, P0: "author solver.schema.json ... so you can benchmark against synthetic fixtures
while A & B build around you"; P4: "benchmark harness against synthetic fixtures") — the
inputs `tests/test_benchmark_performance.py` runs through CP-SAT to check NFR-4 (#306).

These are *not* the same thing as ``packages/contracts/fixtures/`` (also referenced by
``schema.test.ts`` and ``test_contract.py``): that directory holds small canonical examples
used to test the contract itself and is part of the frozen, three-way-signed-off contract
surface (CLAUDE.md §2). These are Dev C's own solver-benchmark inputs — large, synthetic,
and living in `services/solver` because nobody else needs to sign off on them changing.

Deterministic (seeded) so re-running this script reproduces byte-identical fixtures; that
matters for the nightly benchmark suite SSD §8.4 asks for, which needs stable inputs to make
performance regressions visible rather than noise from a fixture that silently changed shape.

Run: ``python services/solver/benchmarks/generate_fixtures.py``, then ``pnpm format`` — the
repo's Prettier pass reformats the JSON slightly from Python's own ``json.dumps`` output, and
``pnpm format:check`` in CI expects that.
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


def _chunks(items: list[str], count: int) -> list[list[str]]:
    size = math.ceil(len(items) / count)
    return [items[i : i + size] for i in range(0, len(items), size)]

# ---------------------------------------------------------------------------------------------
# School exam week — SSD §5.2 D-1: "25 subjects, 200 students with different subject
# combinations, 6 rooms, a two-week window, hard rule of no two exams for one student on the
# same day."
# ---------------------------------------------------------------------------------------------

SCHOOL_SUBJECT_COUNT = 25
SCHOOL_STUDENT_COUNT = 200
SCHOOL_ROOM_COUNT = 6
# Every hall seats the largest subject (71 students), because a room never takes more people
# than it seats (#426). At 60, 9 of the 25 subjects fit no hall and the job is refused.
SCHOOL_HALL_SEATS = 80
SCHOOL_EXAM_DURATION_MIN = 120
SCHOOL_HORIZON_START = "2026-09-07T06:00:00.000Z"
SCHOOL_HORIZON_END = "2026-09-21T18:00:00.000Z"  # two weeks
SCHOOL_STREAM_COUNT = 2  # see generate_school_fixture's docstring note on why this exists


def generate_school_fixture() -> dict:
    rng = random.Random(20260907)  # seeded: same date the horizon starts on, for memorability

    subject_ids = [f"subj-{i + 1:02d}" for i in range(SCHOOL_SUBJECT_COUNT)]
    student_ids = [f"stu-{i + 1:03d}" for i in range(SCHOOL_STUDENT_COUNT)]

    # Every student takes 6-9 subjects (a realistic exam-season load). An earlier version of
    # this generator drew that load uniformly from all 25 subjects, independently per student —
    # with 200 students doing that, every one of the 25*24/2 subject pairs ends up sharing at
    # least one student almost surely, so "no two exams for one student on the same day" (this
    # fixture's `max_per_day: 1`) needs one exam day per subject: 25 days, into a horizon with
    # room for about 15. That schedule cannot exist — not a solver limitation, a property of the
    # instance — and #306's CP-SAT model proved it (correctly) where the P0 greedy stub had only
    # failed silently on the tail subjects. Real cohorts don't choose that way: a chemistry
    # student's other subjects mostly come from chemistry-adjacent electives, not ancient
    # history and studio art with equal odds. Streams model that specialisation — each student
    # draws almost their whole load from one of a few subject groups — which keeps the
    # exam-clash graph the sparse, colourable shape a real timetable has, while still leaving a
    # non-trivial packing problem inside each stream for the solver to actually solve.
    streams = _chunks(subject_ids, SCHOOL_STREAM_COUNT)
    subject_participants: dict[str, list[str]] = {s: [] for s in subject_ids}
    for student in student_ids:
        stream = rng.choice(streams)
        load = rng.randint(6, 9)
        within_stream = rng.sample(stream, min(load, len(stream)))
        remaining = load - len(within_stream)
        electives: list[str] = []
        if remaining > 0:
            outside_stream = [s for s in subject_ids if s not in stream]
            electives = rng.sample(outside_stream, min(remaining, len(outside_stream)))
        for subject in within_stream + electives:
            subject_participants[subject].append(student)

    # A subject nobody chose would be a session with zero participants, which the schema
    # allows but no real exam board would schedule — top it up rather than leave it empty.
    for subject, roster in subject_participants.items():
        if not roster:
            roster.extend(rng.sample(student_ids, 3))

    sessions = [
        {
            "id": subject,
            "duration_min": SCHOOL_EXAM_DURATION_MIN,
            "participants": sorted(subject_participants[subject]),
            "resource_class": "exam_hall",
        }
        for subject in subject_ids
    ]

    participants = [
        {
            "id": student,
            "busy": [],
            # SSD's own wording for this scenario's hard rule: "no two exams for one student
            # on the same day" — the contract expresses per-participant daily throttling as a
            # plain field, not a named hard-constraint type (that closed enum has no entry for
            # it), so this is the correct place for it, not an omission.
            "max_per_day": 1,
        }
        for student in student_ids
    ]

    resources = [
        {"id": f"hall-{chr(ord('a') + i)}", "class": "exam_hall", "capacity": SCHOOL_HALL_SEATS, "busy": []}
        for i in range(SCHOOL_ROOM_COUNT)
    ]

    return {
        "horizon": {"start": SCHOOL_HORIZON_START, "end": SCHOOL_HORIZON_END, "tz": "Europe/Zagreb"},
        "sessions": sessions,
        "participants": participants,
        "resources": resources,
        "hard": [
            {"type": "no_double_booking"},
            {"type": "min_gap_between_sessions", "params": {"min_gap_min": 60}},
        ],
        "soft": [
            {"type": "compactness", "weight": 1},
            {"type": "fair_load", "weight": 2},
        ],
        "objective": "compact",
    }


# ---------------------------------------------------------------------------------------------
# Club term timetable — SSD §5.2 D-1: "6 coaches, 4 spaces, 20 weekly classes, coach
# availability and qualification constraints."
# ---------------------------------------------------------------------------------------------

CLUB_COACH_COUNT = 6
CLUB_SPACE_COUNT = 4
CLUB_CLASS_COUNT = 20
CLUB_CLASS_DURATION_MIN = 60
CLUB_HORIZON_START = "2026-09-07T06:00:00.000Z"
CLUB_HORIZON_END = "2026-09-14T21:00:00.000Z"  # one representative week of the term


def generate_club_fixture() -> dict:
    rng = random.Random(20260907)

    coach_ids = [f"coach-{i + 1}" for i in range(CLUB_COACH_COUNT)]
    space_ids = [f"mat-{i + 1}" for i in range(CLUB_SPACE_COUNT)]
    class_ids = [f"class-{i + 1:02d}" for i in range(CLUB_CLASS_COUNT)]

    # Qualification: which coach *can* teach a given class is exactly "who is that class's
    # participant" here — there's no separate qualification field in the contract, and none is
    # needed, since a session's participant list already is the eligibility set.
    sessions = [
        {
            "id": class_id,
            "duration_min": CLUB_CLASS_DURATION_MIN,
            "participants": [rng.choice(coach_ids)],
            "resource_class": "mat",
        }
        for class_id in class_ids
    ]

    # Coach availability: each coach is unavailable for a couple of representative blocks
    # during the week (a day job, a fixed commitment), rather than free the whole horizon —
    # an always-free coach would make the fixture trivially easy to place.
    participants = []
    for coach in coach_ids:
        busy_day_offset = rng.randint(0, 6)
        busy_start_hour = rng.choice([6, 9, 15])
        participants.append(
            {
                "id": coach,
                "busy": [
                    {
                        "start": f"2026-09-{7 + busy_day_offset:02d}T{busy_start_hour:02d}:00:00.000Z",
                        "end": f"2026-09-{7 + busy_day_offset:02d}T{busy_start_hour + 3:02d}:00:00.000Z",
                    }
                ],
            }
        )

    resources = [{"id": space, "class": "mat", "capacity": 1, "busy": []} for space in space_ids]

    return {
        "horizon": {"start": CLUB_HORIZON_START, "end": CLUB_HORIZON_END, "tz": "Europe/Zagreb"},
        "sessions": sessions,
        "participants": participants,
        "resources": resources,
        "hard": [
            {"type": "no_double_booking"},
            {"type": "min_gap_between_sessions", "params": {"min_gap_min": 15}},
        ],
        "soft": [
            {"type": "fair_load", "weight": 3},
            {"type": "preferred_time_of_day", "weight": 1},
        ],
        "objective": "balanced",
    }


def main() -> None:
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    fixtures = {
        "school-200-students.json": generate_school_fixture(),
        "club-6-coaches.json": generate_club_fixture(),
    }
    for filename, payload in fixtures.items():
        path = FIXTURES_DIR / filename
        path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")


if __name__ == "__main__":
    main()
