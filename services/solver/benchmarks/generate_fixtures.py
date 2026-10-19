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

# NFR-4's own size (#723): "60 events / 200 participants". The D-1 school above has 25, so this
# is the same school with more subjects. Five streams of 12 keep it schedulable: within a stream
# nearly every pair of subjects shares a student, so a stream needs 12 of the 14 days.
NFR4_SUBJECT_COUNT = 60
NFR4_STREAM_COUNT = 5


def generate_school_fixture(
    subject_count: int = SCHOOL_SUBJECT_COUNT, stream_count: int = SCHOOL_STREAM_COUNT
) -> dict:
    rng = random.Random(20260907)  # seeded: same date the horizon starts on, for memorability

    subject_ids = [f"subj-{i + 1:02d}" for i in range(subject_count)]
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
    streams = _chunks(subject_ids, stream_count)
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


# ---------------------------------------------------------------------------------------------
# Gimnazija mock Matura — the P4 exit's school, from public data rather than a partner (#444).
# A Croatian gimnazija schedules its own fortnight of mock Matura papers for its final year.
# Everything below is either an official published figure (source named beside it) or an
# assumption marked as one; no person's data is used — students are anonymous class seats.
#
#   - Papers and durations: NCVVO, "Kalendar i vremenik provedbe ispita – prvi rok 2025./2026."
#   - Who sits what: NCVVO, "Konačni rezultati državne mature 2025." (16 July 2025) — 28,481
#     candidates; maths A 10,555 / B 16,415; English A 15,951 / B 10,176; German A 235 / B 625;
#     elective counts as in MATURA_ELECTIVES; 4.5 subjects per gimnazija candidate.
#   - Class size: Državni pedagoški standard, NN 63/2008 — 20 to 28 pupils a class.
#   - One written exam a day, and at most four a week: Pravilnik o načinima, postupcima i
#     elementima vrednovanja učenika, čl. 8. (`max_per_day: 1`, and `max_per_week: 4` since
#     #446).
#   - Start time: every Matura paper starts at 09:00 or 14:00 (NCVVO's conduct rules); with one
#     exam a day, a school's own mock runs them all at 09:00.
# ---------------------------------------------------------------------------------------------

MATURA_CLASS_COUNT = 8  # assumed: a large gimnazija (III. gimnazija Osijek has 6, XVI. Zagreb 5)
MATURA_CLASS_SIZE = 25  # inside NN 63/2008's 20–28
MATURA_START = "09:00"
MATURA_DAYS = ["mon", "tue", "wed", "thu", "fri"]
# Mon 12 – Fri 23 April 2027, midnight to midnight in Zagreb (CEST, UTC+2): two school weeks.
MATURA_HORIZON_START = "2027-04-11T22:00:00.000Z"
MATURA_HORIZON_END = "2027-04-23T22:00:00.000Z"

# Compulsory papers: (session id, duration in minutes). Both Croatian papers are sat by all.
MATURA_CROATIAN = [("hrvatski-test", 180), ("hrvatski-esej", 160)]
MATURA_MATHS = {"A": ("matematika-a", 180), "B": ("matematika-b", 150)}
MATURA_LANGUAGES = {
    ("engleski", "A"): ("engleski-a", 180),
    ("engleski", "B"): ("engleski-b", 105),
    ("njemacki", "A"): ("njemacki-a", 180),
    ("njemacki", "B"): ("njemacki-b", 130),
}
MATURA_MATHS_A_SHARE = 0.55  # assumed: above the national 39%, which counts vocational schools
MATURA_GERMAN_SHARE = 0.04  # assumed: German in place of English; nationally 860 of 27k
MATURA_ENGLISH_A_SHARE = 0.85  # assumed: above the national 61%, as for maths
MATURA_GERMAN_A_SHARE = 235 / (235 + 625)  # national

# Electives: session id → (duration in minutes, candidates who sat it in 2025, nationally).
MATURA_ELECTIVES = {
    "fizika": (180, 6905),
    "biologija": (150, 4720),
    "politika-i-gospodarstvo": (90, 3919),
    "kemija": (180, 3453),
    "informatika": (100, 2498),
    "psihologija": (90, 2328),
    "likovna-umjetnost": (120, 1337),
    "sociologija": (90, 657),
    "povijest": (135, 498),
    "geografija": (90, 252),
}
# Assumed: how many electives a student takes, 0–4. Gives a mean of 4.55 subjects with the
# three compulsory ones, against the published gimnazija mean of 4.5.
MATURA_ELECTIVE_COUNT_WEIGHTS = [20, 30, 30, 15, 5]
# Assumed: which electives go together is not published. Each student follows a track and
# draws an elective from it with MATURA_IN_TRACK odds, otherwise from all of them; either way
# weighted by the national counts.
MATURA_TRACKS = {
    "engineering": (30, ["fizika", "informatika", "kemija"]),
    "biomedical": (25, ["biologija", "kemija", "fizika", "psihologija"]),
    "social": (35, ["politika-i-gospodarstvo", "psihologija", "sociologija", "povijest", "geografija"]),
    "arts": (10, ["likovna-umjetnost", "psihologija", "povijest"]),
}
MATURA_IN_TRACK = 0.85

# Rooms. The sports hall seats the whole year at once: NN 63/2008 gives a school of this size a
# 30 × 20 m two-part hall, about 3 m² a candidate (assumed). Two classrooms at exam spacing
# (assumed 14 of their 28 seats) take small papers. A room holds several papers at once up to
# its seats (`resource_capacity`), as a Matura hall does.
MATURA_ROOMS = [("sportska-dvorana", 200), ("ucionica-1", 14), ("ucionica-2", 14)]


def _end_of(start: str, duration_min: int) -> str:
    hours, minutes = map(int, start.split(":"))
    total = hours * 60 + minutes + duration_min
    return f"{total // 60:02d}:{total % 60:02d}"


def generate_gimnazija_fixture() -> dict:
    rng = random.Random(20270412)  # the fortnight's first day

    students = [
        f"4{chr(ord('a') + c)}-{n + 1:02d}" for c in range(MATURA_CLASS_COUNT) for n in range(MATURA_CLASS_SIZE)
    ]
    durations = dict(MATURA_CROATIAN)
    durations.update(MATURA_MATHS.values())
    durations.update(MATURA_LANGUAGES.values())
    durations.update({sid: duration for sid, (duration, _) in MATURA_ELECTIVES.items()})
    rosters: dict[str, list[str]] = {sid: [] for sid in durations}

    tracks = list(MATURA_TRACKS)
    track_weights = [weight for weight, _ in MATURA_TRACKS.values()]
    electives = list(MATURA_ELECTIVES)
    for student in students:
        papers = [sid for sid, _ in MATURA_CROATIAN]
        papers.append(MATURA_MATHS["A" if rng.random() < MATURA_MATHS_A_SHARE else "B"][0])
        if rng.random() < MATURA_GERMAN_SHARE:
            level = "A" if rng.random() < MATURA_GERMAN_A_SHARE else "B"
            papers.append(MATURA_LANGUAGES[("njemacki", level)][0])
        else:
            level = "A" if rng.random() < MATURA_ENGLISH_A_SHARE else "B"
            papers.append(MATURA_LANGUAGES[("engleski", level)][0])

        track = MATURA_TRACKS[rng.choices(tracks, weights=track_weights)[0]][1]
        count = rng.choices(range(len(MATURA_ELECTIVE_COUNT_WEIGHTS)), weights=MATURA_ELECTIVE_COUNT_WEIGHTS)[0]
        chosen: list[str] = []
        for _ in range(count):
            pool = [e for e in (track if rng.random() < MATURA_IN_TRACK else electives) if e not in chosen]
            pool = pool or [e for e in electives if e not in chosen]
            chosen.append(rng.choices(pool, weights=[MATURA_ELECTIVES[e][1] for e in pool])[0])

        for sid in papers + chosen:
            rosters[sid].append(student)

    # A paper nobody chose is not sat, so it is not scheduled.
    sessions = [
        {"id": sid, "duration_min": durations[sid], "participants": roster, "resource_class": "exam_room"}
        for sid, roster in rosters.items()
        if roster
    ]

    # Every paper starts at 09:00: a window exactly as long as the paper leaves it one start a
    # day. One constraint per duration, naming the papers that last it.
    by_duration: dict[int, list[str]] = {}
    for session in sessions:
        by_duration.setdefault(session["duration_min"], []).append(session["id"])
    start_at_nine = [
        {
            "type": "opening_hours",
            "params": {"days": MATURA_DAYS, "start": MATURA_START, "end": _end_of(MATURA_START, duration)},
            "applies_to": sids,
        }
        for duration, sids in sorted(by_duration.items())
    ]

    return {
        "horizon": {"start": MATURA_HORIZON_START, "end": MATURA_HORIZON_END, "tz": "Europe/Zagreb"},
        "sessions": sessions,
        # At most four written exams a week, too (the same Pravilnik, čl. 8.; #446).
        "participants": [
            {"id": student, "busy": [], "max_per_day": 1, "max_per_week": 4} for student in students
        ],
        "resources": [
            {"id": rid, "class": "exam_room", "capacity": seats, "busy": []} for rid, seats in MATURA_ROOMS
        ],
        "hard": [{"type": "no_double_booking"}, {"type": "resource_capacity"}, *start_at_nine],
        "soft": [],
        "objective": "balanced",
    }


def main() -> None:
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    fixtures = {
        "school-200-students.json": generate_school_fixture(),
        "school-200-students-60-exams.json": generate_school_fixture(
            NFR4_SUBJECT_COUNT, NFR4_STREAM_COUNT
        ),
        "club-6-coaches.json": generate_club_fixture(),
        "gimnazija-mock-matura.json": generate_gimnazija_fixture(),
    }
    for filename, payload in fixtures.items():
        path = FIXTURES_DIR / filename
        path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")


if __name__ == "__main__":
    main()
