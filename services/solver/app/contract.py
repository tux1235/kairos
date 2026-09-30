"""Loads the shared solver contract.

The schema lives in ``packages/contracts`` and is owned jointly by all three developers
(SSD §7.3). The Python service reads that file directly rather than keeping its own copy —
two copies of a contract is two contracts.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from jsonschema import Draft202012Validator

# services/solver/app/contract.py → repository root
REPO_ROOT = Path(__file__).resolve().parents[3]
SOLVER_SCHEMA_PATH = REPO_ROOT / "packages" / "contracts" / "solver.schema.json"
FIXTURES_DIR = REPO_ROOT / "packages" / "contracts" / "fixtures"

SERVICE_VERSION = "0.3.0"


@lru_cache(maxsize=1)
def solver_schema() -> dict:
    with SOLVER_SCHEMA_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


@lru_cache(maxsize=1)
def contract_version() -> str:
    return solver_schema()["x-contract-version"]


def solver_version() -> str:
    """Pinned onto every job so regenerating an old job reproduces the old result (SSD §6.5)."""
    return f"{SERVICE_VERSION}+contract.{contract_version()}"


@lru_cache(maxsize=1)
def _validator() -> Draft202012Validator:
    # format_checker enables date-time checking, which is what rejects naive local times.
    return Draft202012Validator(
        solver_schema(),
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


def validator_for(definition: str) -> Draft202012Validator:
    """A validator for any named type in the contract, e.g. ``SolveResult``."""
    schema = dict(solver_schema())
    schema["$ref"] = f"#/$defs/{definition}"
    return Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)


def schema_errors(payload: object) -> list[tuple[str, str]]:
    """``(path, message)`` for each schema violation; empty when the payload conforms."""
    errors = sorted(_validator().iter_errors(payload), key=lambda error: list(error.path))
    return [
        ("/".join(str(part) for part in error.path) or "<root>", error.message) for error in errors
    ]
