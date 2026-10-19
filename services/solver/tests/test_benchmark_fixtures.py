"""Guards `services/solver/benchmarks/fixtures/` — the synthetic 200-student school and
6-coach club SSD §5.2 (D-1) and the P4 roadmap entry name explicitly. These are Dev C's own
benchmark inputs (see `generate_fixtures.py`'s docstring for why they're not in
`packages/contracts/fixtures/`), so this suite validates them against the *shared* schema
without editing that schema, and checks the referential integrity a JSON Schema can't express
(every session participant/resource_class actually exists).
"""

from __future__ import annotations

import json

from app.contract import REPO_ROOT, schema_errors
from app.validate import ENFORCED_HARD_CONSTRAINTS

BENCHMARK_FIXTURES_DIR = REPO_ROOT / "services" / "solver" / "benchmarks" / "fixtures"


def load_benchmark_fixture(name: str) -> dict:
    with (BENCHMARK_FIXTURES_DIR / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def assert_referentially_sound(request: dict) -> None:
    participant_ids = {p["id"] for p in request["participants"]}
    resource_classes = {r["class"] for r in request.get("resources", [])}

    for session in request["sessions"]:
        for participant_id in session["participants"]:
            assert participant_id in participant_ids, (
                f"session {session['id']} references unknown participant {participant_id}"
            )
        resource_class = session.get("resource_class")
        if resource_class is not None:
            assert resource_class in resource_classes, (
                f"session {session['id']} wants resource_class '{resource_class}', "
                f"which no resource in the fixture has"
            )


def test_school_fixture_is_schema_valid() -> None:
    assert schema_errors(load_benchmark_fixture("school-200-students.json")) == []


def test_school_fixture_matches_the_ssd_scenario_shape() -> None:
    # SSD §5.2 D-1: "25 subjects, 200 students with different subject combinations, 6 rooms,
    # a two-week window, hard rule of no two exams for one student on the same day."
    request = load_benchmark_fixture("school-200-students.json")
    assert len(request["sessions"]) == 25
    assert len(request["participants"]) == 200
    assert len(request["resources"]) == 6
    assert all(p.get("max_per_day") == 1 for p in request["participants"])
    horizon_days = _span_days(request["horizon"])
    assert horizon_days == 14
    assert_referentially_sound(request)


def test_school_fixture_subjects_are_not_suspiciously_uniform() -> None:
    # A generator bug that gave every subject the same roster size would still pass the shape
    # assertions above; this is the check that would actually catch it.
    request = load_benchmark_fixture("school-200-students.json")
    sizes = {len(s["participants"]) for s in request["sessions"]}
    assert len(sizes) > 1, "every subject has the same number of students — looks generated wrong"
    assert all(size > 0 for size in [len(s["participants"]) for s in request["sessions"]])


def test_school_fixture_halls_seat_every_subject() -> None:
    # A room never takes more people than it seats (#426), so a subject bigger than every hall
    # would make NFR-4's benchmark time a job that is refused before it is solved.
    request = load_benchmark_fixture("school-200-students.json")
    largest_hall = max(r["capacity"] for r in request["resources"])
    largest_subject = max(len(s["participants"]) for s in request["sessions"])
    assert largest_subject <= largest_hall


def test_nfr4_school_is_nfr4s_size_and_sound() -> None:
    # NFR-4: "a schedule of 60 events / 200 participants" (#723). The D-1 school, more subjects.
    request = load_benchmark_fixture("school-200-students-60-exams.json")
    assert schema_errors(request) == []
    assert len(request["sessions"]) == 60
    assert len(request["participants"]) == 200
    assert all(p.get("max_per_day") == 1 for p in request["participants"])
    assert _span_days(request["horizon"]) == 14
    assert_referentially_sound(request)
    largest_hall = max(r["capacity"] for r in request["resources"])
    assert max(len(s["participants"]) for s in request["sessions"]) <= largest_hall
    assert len({len(s["participants"]) for s in request["sessions"]}) > 1


def test_club_fixture_is_schema_valid() -> None:
    assert schema_errors(load_benchmark_fixture("club-6-coaches.json")) == []


def test_club_fixture_matches_the_ssd_scenario_shape() -> None:
    # SSD §5.2 D-1: "6 coaches, 4 spaces, 20 weekly classes, coach availability and
    # qualification constraints."
    request = load_benchmark_fixture("club-6-coaches.json")
    assert len(request["participants"]) == 6
    assert len(request["resources"]) == 4
    assert len(request["sessions"]) == 20
    assert all(len(s["participants"]) == 1 for s in request["sessions"]), (
        "qualification here is expressed as the sole participant on the class session"
    )
    assert all(p["busy"] for p in request["participants"]), (
        "an always-free coach would make the fixture trivially easy to place"
    )
    assert_referentially_sound(request)


def test_both_fixtures_declare_only_hard_constraints_the_engine_knows() -> None:
    # Now vacuous by construction (#306 enforces the full enum, so this is a subset-of-itself
    # check) — kept as a tripwire: if a fixture ever grows a 6th, not-yet-real constraint type,
    # this is what would catch it before /validate does.
    for name in ("school-200-students.json", "club-6-coaches.json"):
        request = load_benchmark_fixture(name)
        types = {c["type"] for c in request.get("hard", [])}
        assert types <= ENFORCED_HARD_CONSTRAINTS, (
            f"{name} uses a hard constraint this engine doesn't enforce: "
            f"{types - ENFORCED_HARD_CONSTRAINTS}"
        )


def _span_days(horizon: dict) -> int:
    from datetime import datetime

    start = datetime.fromisoformat(horizon["start"])
    end = datetime.fromisoformat(horizon["end"])
    return round((end - start).total_seconds() / 86400)
