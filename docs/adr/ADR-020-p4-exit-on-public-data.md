# ADR-020 — P4's exit is judged on a school built from public data

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-02 (relayed by the owner)
- **Date:** 2026-10-02
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §10 (P4, P7), D-1, NFR-4, issue #444

## Context

SSD §10's P4 exit: "the synthetic 200-student exam-week fixture produces a valid, conflict-free
schedule that a human coordinator judges usable, within NFR-4 timing. Run it past one real school
or club before declaring the phase closed."

The team has no real school or club to run it past, and no way to find one before P4 would
otherwise close. The one school input, `school-200-students.json`, is synthetic all the way
through: 25 subjects of 120 minutes each, students drawn at random from two streams, six identical
halls. On it the owner could not judge "usable" (#364): nothing in it is real enough to judge.

#444 adds `gimnazija-mock-matura.json`: a Croatian gimnazija's own mock Matura fortnight, whose
shape is taken from official, public, aggregate sources, with no personal data:

- the papers and their durations, from NCVVO's 2025/26 timetable;
- who sits what, from NCVVO's 2025 results release: compulsory Croatian, maths and a language with
  their level split, electives in national order, and 4.5 subjects per gimnazija candidate;
- class size, from NN 63/2008;
- one written exam a day, from the assessment regulation (Pravilnik o vrednovanju, čl. 8.).

Which subjects a student takes _together_ is not published, so it is assumed, through four study
tracks. The generator marks each assumption beside its number.

On it, the solver places all 18 papers at 09:00 on weekdays, one a day per student, in about 2 s.
`test_gimnazija_fixture.py` recounts every rank from its assignments.

## Decision

**P4's exit is met when `gimnazija-mock-matura.json` produces a valid, conflict-free schedule
within NFR-4 timing that the team, acting as the coordinator, judges usable.** The real school or
club moves to P7, whose closed beta already requires "at least one real school or club running an
actual exam week or term timetable through the product".

## Why

1. **A real school is not lost, only moved.** P7 already has one. Asking for it at P4 as well
   blocks P5 on something the team cannot schedule.
2. **"Usable" can only be judged on an input that is shaped like a school.** The synthetic
   fixture's durations, subjects and choices are invented. This one's come from published figures,
   so a coordinator can recognise what the schedule should look like.
3. **The data is clean to use.** Official texts of state bodies are not protected by copyright
   under Croatian law (ZAPSP). The fixture is derived from aggregates and holds no person's data.

## Trade-offs accepted

The fixture cannot show what only a real school would. Three rules a real school needs **cannot
be stated in the contract today**, so the fixture leaves them out. A real coordinator would hit
each of them:

- **One exam in several rooms at the same start.** A session takes one room, so the fixture's
  sports hall seats the whole year. A school without such a hall cannot sit Croatian at all.
- **Two start times a day** (Matura's 09:00 and 14:00). A session's daily window is a single
  range, so the fixture runs everything at 09:00.
- **At most four written exams a week.** There is only a per-day limit. Three of the first four
  ranks broke it (9, 3 and 3 student-weeks with 5). It is the one rule of the three that the law
  requires, so it is filed to be fixed before P4 closes: **#446**, `Participant.max_per_week`, a
  contract change.
  _(Amended 2026-10-03, #446: the contract states it now, `Participant.max_per_week`, contract
  `1.2.0`, a hard rule. The fixture sets 4 for every student, and every rank keeps it. Two rules
  of the three remain unstated.)_

Which subjects a student takes together is assumed, not measured.

## Revisit condition

P7's real school or club finds the schedules unusable for a reason this fixture could not show,
such as the three rules above. Each such rule then becomes contract work (`solver.schema.json`,
all three to sign) ahead of launch.

## Consequences

SSD §10's P4 exit carries this note:

> _(Amended 2026-10-02, ADR-020: judged on `gimnazija-mock-matura.json`, a school built from public
> Matura data, by the team acting as coordinator; the real school or club moves to P7's closed
> beta.)_

PROJECT.md records P4's exit as the team's judgement of that schedule. #446 (the weekly limit)
and #442 come before that judgement.
