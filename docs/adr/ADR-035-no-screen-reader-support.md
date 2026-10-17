# ADR-035 — No screen-reader support in v1.0

- **Status:** Accepted. The owner decided (2026-10-17).
- **Date:** 2026-10-17
- **Deciders:** the owner
- **Related:** SSD NFR-6, §3.3, §10 P6; ADR-010, ADR-024; issue #722

## Context

NFR-6 asked for four things: WCAG 2.2 AA on the web, full screen-reader labelling on mobile,
Dynamic Type, and nothing said by colour alone. #722, the accessibility audit, is a third of P6's
exit. Its web pass (axe, keyboard, reflow) ran and was fixed on 2026-10-16. What was left was a
person's NVDA pass on the web, then VoiceOver and TalkBack on devices.

## Decision

1. **Screen-reader support is out of scope for v1.0.** NFR-6 no longer asks for screen-reader
   labelling, and #722 runs no NVDA, VoiceOver or TalkBack pass.
2. **The rest of NFR-6 holds:** AA contrast, keyboard use and reflow on the web, Dynamic Type,
   and nothing said by colour alone (ADR-010, ADR-024 and the token contrast tests keep it).
3. **Nothing already built is taken out.** The labels, landmarks and headings that exist stay;
   they are no longer required, and no further work is done for screen readers.

## Why

The owner judged it out of scope for what Kairos is: a visual calendar whose core features
(colour-coding, the board, the schedule overlay) are read by eye. The NVDA, VoiceOver and
TalkBack passes were the largest part of #722 still to do. The parts that stay serve low vision
and colour blindness, and the shipped design already rests on them.

## Trade-offs accepted

- **Blind people cannot be expected to use Kairos.** That includes a participant answering an
  availability link (D-2), who needs no account and may not have chosen the tool.
- **"WCAG 2.2 AA" is no longer a full claim.** The success criteria that only a screen reader
  checks (names, roles, values) are not tested, so Kairos cannot state AA conformance.
- **Existing labels may drift.** Nothing checks them, so they can go stale as the views change.

## Revisit condition

An organisation customer (a school or employer) needs a conformance statement to buy, or a
participant reports they could not answer a link with a screen reader. Either reopens this ADR.

## Consequences

- SSD NFR-6, §3.3 and P6's exit are amended to match.
- #722 closes on the web pass already done plus the 200% type device check. The three items
  that pass left about screen-reader semantics (`aria-selected` on buttons, `aria-label` with no
  role, a sheet's h1) are dropped; the 2.4.11 New-button check is keyboard work and stays.
