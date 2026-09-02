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
| `today`         | `#FFF1C4` | `#26241C`   | The poster tint behind the current day. A ground, like `field`.                                |
| `scrim`         | `#14161A` | `#000000`   | The ground a modal is laid over, at `SCRIM_OPACITY` (0.5).                                     |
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
- `scrim` is the one place an opacity is not a contrast risk, because nothing is set on it. It is
  still a **token rather than a hardcoded black**: black over the night board's `#0A0C0F` is very
  nearly no scrim at all, and a modal whose ground does not visibly recede leaves the user unsure
  which layer their next tap reaches.
- **Destructive is stated, not amplified.** `Button`'s `danger` variant is a ruled button in
  `danger` ink, never a filled red one — a solid red button would put a second saturated red on a
  board where the station red already means _now_, and would shout from a footer whose other
  action is the one the user probably wants.
- `packages/ui/test/tokens.test.ts` asserts every contrast pair **on both boards**, in the role
  each colour actually plays. A palette that only holds in daylight is how a dark theme ships
  broken.

## Type

One family. **Which family is the top open decision on this world** — the build currently falls
through to the platform sans, which means SF on iOS, Roboto on Android and the browser default on
web: three faces where PRODUCT.md commits to one design language. A Swiss signage world without a
grotesque of its own is the world's most identifying device left on the table. Sourcing and
self-hosting one is a licensing commitment for the whole team, so it belongs in a decision with
Dev B and Dev C, not in a styling pass. Until then the discipline below is carrying the world
alone, and it is doing more than its share.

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

- **The column-header strip is the departure plate**: the `field` yellow full width, with ink on
  it and today's cell deepened to `fieldPressed`. This is where the yellow earns its place as a
  ground rather than surviving only as button fills.
- **Hairline rules divide, one heavy rule closes.** The board header ends in a 2dp `borderStrong`
  rule.
- **Rank by rule weight.** Hour rails are hairlines in `border`; every sixth is 1dp in
  `borderStrong`, and **drawn after the events** — on a 40-appointment day the fills cover every
  hairline, and a board you cannot find an hour on is the state that most needed the hours.
- **`radius` is 3 / 6 / 10.** A station board is squared off; rounding is a small courtesy on
  pressable things, not a style.
- **The hour gutter is 60dp, sized against the _bold_ reading.** The gutter holds two different
  labels: the hour rails in regular weight, and the now reading in bold with 2dp of padding so its
  ground covers the rail it sits across. Measured at the caption size, "12:00 AM" is 46.8dp
  regular and 51.2dp bold, so a gutter sized against the hour labels clips the one label the user
  actually asked for. Size it against the heaviest thing in it, not the most common.
- **A wrapping row inside a wrapping row needs `flexShrink: 1`.** React Native defaults a flex
  item to `flexShrink: 0`, so the inner row sizes to its contents and overflows the board rather
  than wrapping — its own `flexWrap` is never asked to do anything. The board header's pager is
  that row, and at 320dp it put the appearance control off screen.
- **The time grid is 72dp per hour.** Chosen against the quarter-hour: a 15-minute event is then
  exactly 18dp, one line of caption text plus its border and padding. Denser and every slot on a
  40-appointment day clips its own label.
- **An event states its calendar's colour at its top edge**, at full strength, 3dp — the edge
  where it starts, and the only rule a block owns. It carries no all-round border: boxing every
  block turned a booking day into a barcode. A block clipped by midnight loses the edge and its radius, which is how a
  continuing event reads as continuing rather than as one beginning at 00:00. In the month view,
  where a chip has no duration, the same edge turns to the leading side.

## Touch

**The drawn size of a thing and its target are two different measurements.** At 72dp per hour a
quarter-hour event is 18dp tall, against the 44pt/48dp minimum PRODUCT.md commits to. Growing the
block to meet the minimum would draw fifteen minutes as though they were thirty-seven, so the
block keeps its true height and carries a **44dp touch band centred on the drawn box** instead
(`time-grid-hit.ts`).

Two rules follow, and both are product decisions rather than styling:

- **Bands overlap where blocks are short and consecutive, and the product says so.** The hit test
  returns _every_ candidate rather than the nearest one, and a picker sheet asks which was meant.
  Resolving silently would open the wrong event on a stacked morning and give the user no way to
  tell that it had. Asking costs one tap and is never wrong.
- **Lanes disambiguate horizontally first**, so a busy day is ambiguous only where blocks
  genuinely stack, not everywhere.

A tap that lands _on_ a drawn block is handled by the block itself and is never ambiguous. That
also makes every event its own labelled button, which is what a screen reader and a keyboard
reach — the column's geometry is for pointers only.

**In the month view the whole cell is the target, and a chip inside it is not.** A chip is one
caption line in a cell that is itself barely above the minimum, so giving each chip its own 44dp
band is the conflict `time-grid-hit.ts` exists to resolve, with none of the room that file has to
resolve it in. The cell opens the day; the day view is where an event is reached. Lead and trail
cells are targets too — a day is reachable without paging to its month first.

**A pressed month cell is stated as a rule, not as a ground.** The cell already carries three
grounds — `surface`, `surfaceMuted` outside the month, `today` — and the recessed one has nowhere
left to recede to, so a pressed ground would need a fourth, fifth and sixth value for one
interaction. Instead the press draws the **board header's own 2dp `borderStrong` rule** inset over
the cell: one treatment that reads identically over all three grounds, leaves today's tint and its
red number exactly where they are, costs the palette nothing, and is the depth device this world
already commits to. It is an overlay rather than the cell's own border, so the day number does not
shift 2dp under the finger.

## Forms

Forms are built from the board's own construction: **rows divided by hairline rules, never boxed
fields**. Boxing each input would put a border around every value and turn a short form into a
grid of cells competing with the grid behind it. Rows have no fixed height, because Dynamic Type
is a commitment and a pinned row is the first thing to break under it.

- **A sheet rises over the board rather than replacing it.** What is being edited sits on a grid
  the user is still reading. Depth is the world's own: a **2dp `borderStrong` rule closes the
  sheet's top edge**, the same device the board header ends with, plus the scrim — never a
  shadow, which would be invisible on the night board anyway.
- **Times are set by stepping, not by a picker.** The platform pickers are native modules and
  Kairos ships one component tree to iOS, Android and web (ADR-004); a native picker would break
  the web target or fork the editor per platform. The quarter-hour is also the honest unit, since
  it is what the grid behind the sheet is cut into. The cost is real: retargeting an event three
  months out is slow, and that is the trade.
- **A step that would break an interval is disabled, not refused after the fact.** The end can
  never be dragged below its own start and then reported as an error, so the editor carries no
  validation message at all.
- **An empty title saves as `(No title)`.** Blocking the save behind a required field puts a
  disabled button in front of someone who has already said what they meant; keeping the slot is
  the calendar's job and naming it is optional.

## Motion

Operate mode: the product loads into a task, so there is no entrance choreography.

- **150ms** press feedback and board change; **200ms** for the segmented indicator, ease-out.
- **The signature interaction is the Hilfiker sweep.** The station clock's seconds hand travels a
  full revolution in 58.5 seconds and then _waits at the top_ for the minute to arrive. The now
  rail carries a disc with exactly that timing, and it is the only continuous motion in Kairos.
  The disc travels the rail's **measured** width and comes to rest at its end, so the wait — which
  is the whole character of the clock — happens on screen; and it picks up from the current second
  and re-syncs on every minute step, so its arrival and the rail's step coincide.
- Under **Reduce Motion** the disc is not drawn and the rail simply steps each minute. The
  information was always the rail.

## Components

`Text` · `Button` (primary = ink on the field; quiet = a ruled box; danger = a ruled box in the
destructive token) · `Segmented` (a connected ruled control whose indicator _slides_) · `Switch` ·
`Stepper` · `TextField` · `Field` · `Sheet` · `MonthView` · `TimeGridView` ·
`EventEditor` · `EventPicker`.

`TextField` themes the two browser surfaces a form cannot leave at their defaults: the **caret and
selection take the station red** — the closest thing this world has to a live cursor, and the one
place the accent is not about _now_ — and the placeholder takes `textMuted`, an asserted token,
rather than the platform grey that is chosen against a white page and fails on the night board.

Every interactive component ships default, pressed and disabled — `Segmented`'s cells included,
with a different pressed ground for the live cell and the quiet ones. **Disabled drops to
`surfaceMuted` with muted ink rather than dimming the fill** — the departure yellow at 40% over
the night board is a muddy olive that reads as a rendering fault.

**Appearance is a setting, and it lives in Settings only.** The board carried a `ThemeSwitch`
for one phase — a signage cell reading "Day board" / "Night board" in the pager. It is gone, and
the component with it. Two reasons, and the second is the one that generalises:

- One setting was reachable in two places under two vocabularies. The board said _night board_;
  Settings said _Night_; a phone says _Dark_. Whichever is best, three cannot all be.
- **The pager answers "where am I looking".** A preference nobody changes twice a day was
  spending a slot in the one row a calendar needs for navigating time — on the row that already
  could not fit a fifth control at 390dp.

**Settings names things the way a phone names them: System · Light · Dark.** _Day board_ and
_night board_ stay the names of the two palettes in this document and in the code, where they are
precise and worth having. They are not interface copy. Settings is where someone goes to
recognise a thing, not to admire it — and the helper text under it says one thing, "System
follows the phone", because the control explains the rest by existing.

Selection and state are never carried by colour alone (NFR-6): the live segment has the field
_and_ `aria-selected`; today has the tint _and_ a red number _and_ the word TODAY; the now rail
has the red _and_ its clock reading in the gutter.

## What this world does not do

- No gradients, no glass, no elevation shadows. Depth is rule weight and ground.
- No icon set. Controls are labelled, following the shell's own rule that a destination is never
  carried by a glyph. The navigator's placeholder triangles are suppressed rather than replaced;
  authoring a real mark is an open decision alongside the typeface.
- No kicker. The navigator's own header is off: the board header is the first thing on screen.
- No display face **yet** — see Type. The world's character is currently carried by tracking,
  case, rule and tabular figures alone.

## Honest risk, carried from the direction round

A grid with one red accent is where most careful runs in this category land. The counter is total
commitment to the actual system — the yellow as a real ground, the tabular rule without
exception, rank carried by rules, and the clock's pause. Executed timidly this becomes the
category default wearing a red pixel.
