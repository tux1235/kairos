"""#402: `most_valuable_relaxation` is plain language a coordinator can read.

The contract promises "the single change that would most improve the result, in plain
language". The solver knows only keys, so the sentence names the rule to loosen and never a
participant key, a constraint type or a penalty number; a client names people itself, from
`binding_participant_id` and the violations.
"""

from __future__ import annotations

import re

import pytest

from app.solve import solve

TWO_LOCAL_DAYS = {
    "start": "2026-09-06T22:00:00.000Z",  # 2026-09-07T00:00 in Europe/Zagreb (CEST)
    "end": "2026-09-08T22:00:00.000Z",  # 2026-09-09T00:00 local
    "tz": "Europe/Zagreb",
}

SOFT_TYPES = [
    "compactness",
    "minimise_span",
    "max_sessions_per_day",
    "fair_load",
    "preferred_time_of_day",
]


def _advice(result: dict) -> str:
    assert result["status"] == "succeeded", result.get("error")
    return result["solutions"][0]["explanation"]["most_valuable_relaxation"]


def _assert_plain(text: str) -> None:
    assert "`" not in text
    assert not re.search(r"\d", text), text  # no keys, penalties or magnitudes
    for word in ("p1", "stu-", *SOFT_TYPES, "soft constraint", "penalty", "magnitude"):
        assert word not in text, (word, text)


def _three_sessions_on_two_days(soft: list[dict]) -> dict:
    # Three sessions for p1 over two local days: more than one on some day is forced, and so
    # is a span between sessions, whichever rule is asked for.
    return {
        "horizon": TWO_LOCAL_DAYS,
        "sessions": [
            {"id": f"s{i}", "duration_min": 60, "participants": ["p1"]} for i in range(3)
        ],
        "participants": [
            {
                "id": "p1",
                "busy": [],
                # Avoids the whole horizon, so preferred_time_of_day is broken wherever they go.
                "preferences": [
                    {
                        "interval": {
                            "start": TWO_LOCAL_DAYS["start"],
                            "end": TWO_LOCAL_DAYS["end"],
                        },
                        "score": -1,
                    }
                ],
            }
        ],
        "soft": soft,
        "objective": "balanced",
    }


@pytest.mark.parametrize(
    ("constraint", "phrase"),
    [
        ({"type": "compactness", "weight": 1}, "further apart"),
        ({"type": "minimise_span", "weight": 1}, "longer stretch"),
        ({"type": "max_sessions_per_day", "params": {"max": 1}, "weight": 1}, "in one day"),
        ({"type": "fair_load", "weight": 1}, "busiest day"),
        ({"type": "preferred_time_of_day", "weight": 1}, "asked to avoid"),
    ],
)
def test_each_rule_is_named_in_plain_words(constraint: dict, phrase: str) -> None:
    advice = _advice(solve(_three_sessions_on_two_days([constraint])))
    assert phrase in advice
    _assert_plain(advice)


def test_the_costliest_rule_is_the_one_named() -> None:
    # The day limit at 9 against close together at 1, as in #364's check: splitting the
    # sessions over both days still leaves one day with two, so the day limit costs most.
    body = _three_sessions_on_two_days(
        [
            {"type": "compactness", "weight": 1},
            {"type": "max_sessions_per_day", "params": {"max": 1}, "weight": 9},
        ]
    )
    result = solve(body)
    advice = _advice(result)
    assert "in one day" in advice
    _assert_plain(advice)
    assert result["solutions"][0]["explanation"]["binding_participant_id"] == "p1"


def test_every_other_explanation_is_plain_too() -> None:
    satisfied = solve(
        {
            "horizon": TWO_LOCAL_DAYS,
            "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
            "participants": [{"id": "p1", "busy": []}],
            "soft": [{"type": "max_sessions_per_day", "params": {"max": 1}, "weight": 1}],
            "objective": "balanced",
        }
    )
    none_asked = solve(
        {
            "horizon": TWO_LOCAL_DAYS,
            "sessions": [{"id": "a", "duration_min": 60, "participants": ["p1"]}],
            "participants": [{"id": "p1", "busy": []}],
            "objective": "balanced",
        }
    )
    for result in (satisfied, none_asked):
        _assert_plain(_advice(result))
