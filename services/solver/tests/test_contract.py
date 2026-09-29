"""The Python side of the contract seam.

`packages/contracts/test/schema.test.ts` runs the equivalent assertions in TypeScript against
the same files. If these two suites ever disagree, the seam has drifted and someone has broken
a build downstream (SSD §7.3).
"""

from __future__ import annotations

import json

from app.contract import (
    FIXTURES_DIR,
    SOLVER_SCHEMA_PATH,
    contract_version,
    schema_errors,
    solver_version,
)


def load_fixture(name: str) -> dict:
    with (FIXTURES_DIR / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def test_schema_file_is_where_both_sides_expect_it() -> None:
    assert SOLVER_SCHEMA_PATH.exists(), (
        f"Solver contract not found at {SOLVER_SCHEMA_PATH}. The Python service reads the "
        "TypeScript package's schema on purpose — do not copy it."
    )


def test_contract_version_is_semver() -> None:
    assert contract_version().count(".") == 2


def test_solver_version_pins_both_service_and_contract() -> None:
    version = solver_version()
    assert contract_version() in version
    assert version.startswith("0.2.0")


def test_valid_fixture_passes_schema() -> None:
    assert schema_errors(load_fixture("solve-request.valid.json")) == []


def test_unknown_constraint_type_is_a_schema_error() -> None:
    errors = schema_errors(load_fixture("solve-request.unknown-constraint.json"))
    assert errors, "an unrecognised constraint must not pass validation"
    assert any(path.startswith("hard/") and path.endswith("/type") for path, _ in errors)


def test_an_iana_time_zone_database_is_available() -> None:
    # Fails immediately and legibly if `tzdata` is missing, rather than surfacing as a
    # ZoneInfoNotFoundError from inside a solve on one developer's machine only.
    from zoneinfo import ZoneInfo

    assert ZoneInfo("Europe/Zagreb") is not None
    assert ZoneInfo("America/New_York") is not None


def test_date_time_format_checking_is_actually_switched_on() -> None:
    # jsonschema skips unknown formats silently. If rfc3339-validator is not installed,
    # every date-time in the contract stops being checked and nothing tells you.
    from jsonschema import Draft202012Validator

    assert "date-time" in Draft202012Validator.FORMAT_CHECKER.checkers


def test_naive_local_time_is_rejected() -> None:
    request = load_fixture("solve-request.valid.json")
    request["horizon"]["start"] = "2026-09-07T08:00:00"
    assert schema_errors(request)


def test_missing_required_field_is_rejected() -> None:
    request = load_fixture("solve-request.valid.json")
    del request["objective"]
    assert schema_errors(request)


def _params_default(definition: str, key: str) -> object:
    from app.contract import solver_schema

    return solver_schema()["$defs"][definition]["properties"][key]["default"]


def test_the_contract_documents_the_defaults_the_solver_actually_uses() -> None:
    # #361: the client's constraint editor reads defaults from the contract, not from solve.py.
    # If either side changes alone, this fails.
    from app.solve import DEFAULT_MAX_SESSIONS_PER_DAY, DEFAULT_MIN_GAP_MIN, WEEKDAYS

    assert _params_default("OpeningHoursParams", "days") == list(WEEKDAYS)
    assert _params_default("MinGapBetweenSessionsParams", "min_gap_min") == DEFAULT_MIN_GAP_MIN
    assert _params_default("MaxSessionsPerDayParams", "max") == DEFAULT_MAX_SESSIONS_PER_DAY
