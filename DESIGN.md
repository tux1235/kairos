# Design — Station Time

The visual world of Kairos, recorded from what is built rather than from what was intended.
`PRODUCT.md` owns product truth; this file owns durable visual decisions.

**When this file and `packages/ui/src/tokens.ts` disagree, the tokens are the build and this file
is the intent — fix them together in the same PR** (CLAUDE.md §5).

Chosen 2026-09-01 through the Impeccable direction round (seed `bada1860`), replacing the P1
palette. Kairos is an **Operate** surface: the visitor is completing a task, so scanability,
consistency and native expectations outrank expression, and the brand lives in precise details.

---

## The world

Swiss railway timetables, the Hilfiker station clock (1944), platform and concourse signage. Time
as public infrastructure: set once, set correctly, legible at a glance from across a hall, and
never editorialising about how you should feel about your day.

This is a translated system, not a theme. Three rules carry it:

1. **Colour is a signage code, never decoration.**
2. **Rank comes from weight, case and rule — not from making things bigger.**
3. **Every number that is a time is set in tabular figures.**

## Colour

Two boards, the same token names in both (SSD §10), in `palettes.light` and `palettes.dark`.
Nothing imports a palette directly; components read the live one through `useColour()`.

| Role            | Day board | Night board | What it is for                                                                                 |
| --------------- | --------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `background`    | `#FFFFFF` | `#0A0C0F`   | The page.                                                                                      |
| `surface`       | `#FFFFFF` | `#12151A`   | The board, cards, the column-header band.                                                      |
| `surfaceMuted`  | `#F2F3F5` | `#1A1E25`   | Recessed: days outside the month, an ended day, a disabled control.                            |
| `border`        | `#DBDEE3` | `#2A303A`   | Hairline rules. The board is divided by rules, not boxes.                                      |
| `borderStrong`  | `#14161A` | `#8B95A3`   | The heavy rule under a header, and every sixth hour rail.                                      |
| `text`          | `#14161A` | `#F0F2F5`   | Ink.                                                                                           |
| `textMuted`     | `#5B6169` | `#9AA3AE`   | Secondary ink. Clears 4.5:1 on both grounds it is used against.                                |
| `textInverse`   | `#FFFFFF` | `#0A0C0F`   | Ink on a saturated fill.                                                                       |
| `accent`        | `#C8102E` | `#FF4B55`   | **The moment, and only the moment**: the now rail, today, selection.                           |
| `accentPressed` | `#9E0C23` | `#E03A44`   | Its pressed state.                                                                             |
| `field`         | `#F5C400` | `#F0BF00`   | **The departure-board yellow. A ground, never a text colour.** The primary action.             |
| `fieldPressed`  | `#DDB000` | `#CCA100`   | Its pressed state.                                                                             |
| `onField`       | `#14161A` | `#14161A`   | The only ink allowed on `field` — the same on both boards, because the yellow is still yellow. |
| `today`         | `#FFF7DA` | `#241F0A`   | The poster tint behind the current day. A ground, like `field`.                                |
| `danger`        | `#B3200E` | `#FF6B5A`   | Destructive and error.                                                                         |

**The rules that make this a system rather than a list:**

- `field` and `today` are **grounds**. They have no contrast budget of their own; `field` spends
  it on `onField`, which is the only thing that may sit on it. Setting type in `field` is a bug.
- `accent` is the station red and it means _now_. It is not the "primary action" colour — the
  yellow field is. Spending red on an ordinary button would cost the now rail its meaning.
- Per-calendar event colours (FR-13) arrive from user data and are drawn as **low-alpha tints**
  (16% fill, 45% border) with the label on `colour.text`. A block filled with an arbitrary
  calendar colour cannot promise 4.5:1 for its label; a near-white or near-black tint can, for
  any hue. It also keeps the only saturated red on the board the one that means now.
- `packages/ui/test/tokens.test.ts` asserts every contrast pair **on both boards**, in the role
  each colour actually plays. A palette that only holds in daylight is how a dark theme ships
  broken.

## Type

One family — the platform sans. The discipline is in the treatment, not the typeface.

| Variant   | Size / line | Weight | Tracking |
| --------- | ----------- | ------ | -------- |
| `title`   | 22 / 28     | 700    | −0.3     |
| `heading` | 17 / 22     | 600    | −0.1     |
| `body`    | 15 / 20     | 400    | 0        |
| `label`   | 13 / 16     | 600    | +0.2     |
| `caption` | 11 / 14     | 400    | +0.2     |

Tracking tightens as the type grows, the way a grotesque is set. Two treatments carry the world:

- **`caps`** — tracked uppercase (`CAPS_LETTER_SPACING`, 0.9). The signage treatment, for labels
  that _name_ a thing: `ALL-DAY`, `EUROPE/ZAGREB`, `PON`, control labels. **Never for content the
  user wrote.**
- **`numeric`** — tabular lining figures, on **every number that is a time**: hour rails, the now
  reading, event ranges, day numbers, the header date. A timetable whose digits shift width as
  the minute changes is not a timetable. React Native reads `fontVariant`; `react-native-web`
  drops it silently, so `Text` sets `font-variant-numeric` on web instead — without that the rule
  held on two targets out of three.

## Structure

- **Hairline rules divide, one heavy rule closes.** The board header ends in a 2dp `borderStrong`
  rule; the column-header band sits on `surface` between it and the grid.
- **Rank by rule weight.** Hour rails are hairlines; every sixth is 1dp, so the day is countable
  in blocks without being read.
- **`radius` is 3 / 6 / 10.** A station board is squared off; rounding is a small courtesy on
  pressable things, not a style.
- **The time grid is 72dp per hour.** Chosen against the quarter-hour: a 15-minute event is then
  exactly 18dp, one line of caption text plus its border and padding. Denser and every slot on a
  40-appointment day clips its own label.
- **An event states its calendar's colour at its top edge**, at full strength, 3dp — the edge
  where it starts. A block clipped by midnight loses the edge and its radius, which is how a
  continuing event reads as continuing rather than as one beginning at 00:00. In the month view,
  where a chip has no duration, the same edge turns to the leading side.

## Motion

Operate mode: the product loads into a task, so there is no entrance choreography.

- **150ms** press feedback and board change; **200ms** for the segmented indicator, ease-out.
- **The signature interaction is the Hilfiker sweep.** The station clock's seconds hand travels a
  full revolution in 58.5 seconds and then _waits at the top_ for the minute to arrive. The now
  rail carries a disc with exactly that timing, and it is the only continuous motion in Kairos.
- Under **Reduce Motion** the disc is not drawn and the rail simply steps each minute. The
  information was always the rail.

## Components

`Text` · `Button` (primary = ink on the field; quiet = a ruled box) · `Segmented` (a connected
ruled control whose indicator _slides_) · `ThemeSwitch` · `MonthView` · `TimeGridView`.

Every interactive component ships default, pressed and disabled. **Disabled drops to
`surfaceMuted` with muted ink rather than dimming the fill** — the departure yellow at 40% over
the night board is a muddy olive that reads as a rendering fault.

Selection and state are never carried by colour alone (NFR-6): the live segment has the field
_and_ `aria-selected`; today has the tint _and_ a red number _and_ the word TODAY; the now rail
has the red _and_ its clock reading in the gutter.

## What this world does not do

- No gradients, no glass, no elevation shadows. Depth is rule weight and ground.
- No icon set. Controls are labelled, following the shell's own rule that a destination is never
  carried by a glyph. **The tab bar's placeholder triangles are unresolved** — see PROJECT.md.
- No display face. The world's character is in tracking, case, rule and tabular figures. A
  self-hosted grotesque is a real option later; it is a licensing decision, not a styling one.

## Honest risk, carried from the direction round

A grid with one red accent is where most careful runs in this category land. The counter is total
commitment to the actual system — the yellow as a real ground, the tabular rule without
exception, rank carried by rules, and the clock's pause. Executed timidly this becomes the
category default wearing a red pixel.
