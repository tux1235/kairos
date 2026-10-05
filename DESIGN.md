---
name: Kairos
description: A calendar printed as a risograph — riso inks on paper by day (Overprint), fluorescent inks on black stock by night (Black Stock).
colors:
  background: '#F7F7F3'
  surface: '#F7F7F3'
  surface-muted: '#ECEBE6'
  border: '#D9D7D2'
  border-strong: '#1D1B20'
  text: '#1D1B20'
  text-muted: '#4F4C55'
  text-faint: '#6E6A74'
  text-inverse: '#F7F7F3'
  accent: '#F7409F'
  accent-pressed: '#D92F88'
  on-accent: '#1D1B20'
  field: '#1D1B20'
  field-pressed: '#000000'
  on-field: '#F7F7F3'
  on-field-muted: '#BDB9C4'
  scrim: '#1D1B20'
  danger: '#CF2C45'
typography:
  display:
    fontFamily: 'Bricolage Grotesque (opsz 96)'
    fontSize: '56px'
    fontWeight: 800
    lineHeight: '58px'
    letterSpacing: '-3px'
  title:
    fontFamily: 'Bricolage Grotesque (opsz 30)'
    fontSize: '22px'
    fontWeight: 800
    lineHeight: '26px'
    letterSpacing: '-0.6px'
  heading:
    fontFamily: 'Bricolage Grotesque (opsz 14)'
    fontSize: '16.5px'
    fontWeight: 700
    lineHeight: '20px'
    letterSpacing: '-0.2px'
  body:
    fontFamily: 'Bricolage Grotesque (opsz 14)'
    fontSize: '15px'
    fontWeight: 600
    lineHeight: '20px'
    letterSpacing: '0'
  label:
    fontFamily: 'Bricolage Grotesque (opsz 14)'
    fontSize: '13px'
    fontWeight: 700
    lineHeight: '16px'
    letterSpacing: '0.1px'
  caption:
    fontFamily: 'Bricolage Grotesque (opsz 14)'
    fontSize: '11px'
    fontWeight: 600
    lineHeight: '14px'
    letterSpacing: '0.2px'
rounded:
  sm: '3px'
  md: '8px'
  lg: '18px'
  pill: '999px'
spacing:
  xs: '4px'
  sm: '8px'
  md: '16px'
  lg: '24px'
  xl: '32px'
components:
  button-primary:
    backgroundColor: '{colors.field}'
    textColor: '{colors.on-field}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: '0 20px'
    height: '44px'
  button-primary-pressed:
    backgroundColor: '{colors.field-pressed}'
    textColor: '{colors.on-field}'
  button-quiet:
    backgroundColor: 'transparent'
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: '0 20px'
    height: '44px'
  button-danger:
    backgroundColor: 'transparent'
    textColor: '{colors.danger}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: '0 20px'
    height: '44px'
  button-disabled:
    backgroundColor: 'transparent'
    textColor: '{colors.text-faint}'
  switch-on:
    backgroundColor: '{colors.field}'
    rounded: '{rounded.pill}'
  switch-off:
    backgroundColor: 'transparent'
    rounded: '{rounded.pill}'
  segmented-cell-live:
    backgroundColor: '{colors.field}'
    textColor: '{colors.on-field}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    height: '30px'
  segmented-cell-quiet:
    backgroundColor: 'transparent'
    textColor: '{colors.text}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    height: '30px'
  wheel-row:
    textColor: '{colors.text}'
    typography: '{typography.body}'
    height: '44px'
  text-field:
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.md}'
    padding: '0 16px'
    height: '44px'
---

> **Being replaced (#507, ADR-024).** The team chose a new visual world on 2026-10-05:
> **Overprint** by day and **Black Stock** by night. The tokens above and
> `packages/ui/src/tokens.ts` describe it, and `docs/adr/ADR-024-overprint-and-black-stock.md`
> records the decision. The prose below still describes **Tension**, the world being replaced.
> Its layout, accessibility and behaviour rules stand (targets, the Tabular Rule, the One Clock
> Rule, Ask Don't Guess, the docked plane). Its colour and material rules (the cord, the loaded
> member, the wash, the Borrowed Colour Rule's 3:1 mark) do not. This file is rewritten from the
> built world in #507's last PR.

# Design System: Kairos

## Overview

**Creative North Star: "The Tensegrity Column"**

A tensegrity column is matte carbon rods held apart by cord under tension, standing on a pale
concrete bench. Nothing touches; the structure stands because of what is pulling between the
solid parts. That is the whole argument of this calendar. An appointment is a rigid member —
matte, bounded, with a real end cap. The free time between appointments is the **cord**: the
member actually doing the work. A calendar that draws only the busy parts has drawn the rods and
left out the thing holding them up, and drawing that cord is the one idea every other decision
here descends from.

This is a translated system rather than a theme, and it is deliberately austere. There is one
hue in the entire product. It appears in two forms that are told apart by **shape, never by
tint**: a loaded member is a plate you press, and the cord is a line you read. Rank is carried by
rule weight, case and ground — not by making things bigger, not by colour, and not by shadow.
The one gradient in the system is the wash along a loaded member, and it exists to say _load_,
which is why it appears on the primary button and nowhere else.

Kairos is an **Operate** surface: someone is completing a task, phone-first, often one-handed and
often in seconds. So there is no entrance choreography and no continuous animation on the board.
The single piece of motion in the product is the give a member has under load — a press that dips
and rebounds past its rest length — and it lives on controls, where a finger asked for it.

_Tension replaced **Station Time** on 2026-09-02 at the owner's direction, through a second
Impeccable direction round: the departure-board yellow was rejected, a blue lead was asked for,
and the dealt tensegrity challenger was chosen over the roll's assignment. Station Time lasted a
day and is gone. Its yellow, its station red and its squared-off corners are anti-references, not
history to restore._

_Alternatives under review (owner, 2026-10-04): five direction comps, previews only, in one
gallery at https://claude.ai/artifact/7suV7pWd5rdj3sQuxGi8tz. New directions are added there.
Tension stays the world this file describes until one is chosen, with an ADR._

**Key Characteristics:**

- One hue, two forms — a ground you press and a line you read, never confusable because never the
  same shape.
- Neutral carbon greys. Not a blue-slate ramp: carbon is not blue, and a second blue would cost
  the first one its meaning.
- Rules divide, boxes do not. Hairlines separate; one heavy rule closes.
- Free time is drawn structure, not background.
- Flat by default. No shadows, no glass, no elevation — depth is rule weight, ground and scrim.
- Tabular figures on every number that is a time, on all three targets.
- One clock: `00:00`–`23:59`, never AM/PM.

## Colors

Two benches, the same token names in both, so a component is written once (SSD §10). Nothing
imports a palette directly; components read the live one through `useColour()`. The frontmatter
above carries the **day bench** as the machine-readable layer; the night bench has nowhere to
live in that schema, so both are set out together below — the same values, stated once.

| Role            | Day bench | Night bench | What it is for                                                         |
| --------------- | --------- | ----------- | ---------------------------------------------------------------------- |
| `background`    | `#EDEEE9` | `#0F0F11`   | The bench: the ground everything stands on.                            |
| `surface`       | `#F8F8F5` | `#17171A`   | Raised: the board, its cards, the header band.                         |
| `surfaceMuted`  | `#DEDFD8` | `#1F1F23`   | Slack — carrying nothing: outside the month, disabled, an ended day.   |
| `border`        | `#C6C7BF` | `#2D2D32`   | Hairline rules. The structure is divided by lines, not boxes.          |
| `borderStrong`  | `#1A1B1E` | `#8C8D93`   | The rod: a rule carrying real load — under a header, every sixth hour. |
| `text`          | `#16171A` | `#EFEFF2`   | Ink.                                                                   |
| `textMuted`     | `#54565B` | `#9A9AA2`   | Secondary ink, asserted at 4.5:1 on every ground it is used against.   |
| `textInverse`   | `#FFFFFF` | `#0B0B0D`   | Ink on a saturated fill (`accent` as a mark, `danger`).                |
| `accent`        | `#1A4FD6` | `#6E9BFF`   | **The cord.** Tension only: now, today, selection, focus.              |
| `accentPressed` | `#123CA8` | `#5580E6`   | Its pressed state.                                                     |
| `field`         | `#1B44C4` | `#2450D2`   | **A loaded member.** The primary-action plate, at the anchored end.    |
| `fieldLift`     | `#2A57D8` | `#2E5CE0`   | The lit end of the plate's wash, where the load comes off.             |
| `fieldPressed`  | `#15359C` | `#1B3EA6`   | The plate under a finger.                                              |
| `onField`       | `#FFFFFF` | `#FFFFFF`   | Ink on a loaded member.                                                |
| `onFieldMuted`  | `#DDE6FF` | `#DDE6FF`   | Secondary ink on a loaded member.                                      |
| `scrim`         | `#16171A` | `#000000`   | The ground a modal is laid over, at `SCRIM_OPACITY` (0.5).             |
| `danger`        | `#B3261E` | `#FF6B5A`   | **A failed member.** Destructive and error — the one warm colour.      |

### Primary

- **Cord Blue** — the accent. It means _tension_, and tension means now, today, selection and
  focus. It is drawn as a line, a ring or a mark and is legible as text on `background` on both
  benches, because the now reading is set in it at 11px.
- **Load Blue** — the field. The primary-action plate: solid, radiused, washed from `field` to
  `fieldLift` along the direction of load, pressed like a rod that gives a little.

### Neutral

- **Working Concrete** (day) / **Graphite** (night) — `background` and `surface`. The night bench
  is not an inversion: the concrete goes to graphite and the cord is lifted, because a blue that
  reads on concrete disappears against it.
- **Slack Grey** — `surfaceMuted` and `textMuted`, the ash a member takes when it is carrying
  nothing: disabled, outside the month, an ended day.
- **Carbon** — `text` and `borderStrong`. The greys are **neutral on purpose**. The first pass
  built them on a blue-slate ramp, which is the dark theme every model reaches for and, worse
  here, put a second blue on a bench whose whole discipline is that one blue means tension.

### Named Rules

**The Two Forms Rule.** `field` and `accent` are the same hue because they are the same structure.
They can never be confused because they are never the same shape: **`field` is a ground you press,
`accent` is a line or a ring you read.** Setting type in `field` is a bug; filling a shape with
`accent` is a bug.

**The Ground Budget Rule.** A ground has no contrast budget of its own — it spends it on the one
ink allowed to sit on it. `field` spends its budget on `onField` and `onFieldMuted`, and the pair
that has to hold is the one over `fieldLift`, the lightest end of the wash.

**The No Tint Behind Today Rule.** Today has no ground. A blue column would be a field, and a
neutral one visible against the bench reads as _slack_ — the opposite of what today means. Today
is carried by the cord down its leading edge and the ring around its date.

**The Borrowed Colour Rule.** Per-calendar event colours (FR-13) arrive from user data and are
never trusted as a fill. A block states its calendar's colour at its top edge at full strength,
3dp, and nowhere else; the label sits on `colour.text`. An arbitrary hue cannot promise 4.5:1 for
its label, and a board of filled blocks would put a dozen competing hues beside the one blue that
means something. The one place a calendar colour fills a shape is a **swatch**, because nothing is
set on it — and an overlay's **rod** is a swatch drawn long (#470). The colours themselves are a fixed palette (`calendarColours`, owner 2026-09-16): ten
named hues, each holding 3:1 as a mark on both benches from one value, which is why there is no
yellow — a yellow dark enough for the day bench is `Gold`. `Blue` is `0001`'s default.

**The Stated-Not-Amplified Rule.** Destructive is a ruled button in `danger` ink, never a filled
red plate. Red here means a _failed_ member; a solid one would shout from a footer whose other
action is the one the user probably wants. **One stated exception:** the Tasks tab's `OVERDUE` head is
set in `danger` ink (owner, 2026-10-03), because an overdue task is a commitment that has slipped —
see Tasks (#467).

## Typography

**Display font:** none. **Body font:** the platform sans (SF Pro on iOS, Roboto on Android, the
browser default on web).

**Character:** a tight neo-grotesque scale where tracking closes as the type grows, the way a
grotesque is set. **The absent face is this world's largest open decision** — the build currently
renders three different faces on three targets where `PRODUCT.md` commits to one design language.
Self-hosting a face is a licensing commitment for the whole team, so it belongs in a decision with
Dev B and Dev C rather than in a styling pass. Until then, case, tracking, rule weight and tabular
figures carry the world alone, and they are doing more than their share.

### Hierarchy

- **Title** (700, 22/28, −0.3): the board header's date, a screen's own name.
- **Heading** (600, 17/22, −0.1): a section, a sheet's grouped content.
- **Body** (400, 15/20, 0): values, event titles, ordinary reading.
- **Label** (600, 13/16, +0.2): controls, row names, buttons.
- **Caption** (400, 11/14, +0.2): hour rails, the now reading, event ranges, month chips.

### Named Rules

**The Tabular Rule.** Every number that is a time is set in tabular lining figures — hour rails,
the now reading, event ranges, day numbers, the header date. A timetable whose digits shift width
as the minute changes is not a timetable. React Native reads `fontVariant`; `react-native-web`
drops it silently, so `Text` sets `font-variant-numeric` on web instead. Without that fork the
rule held on two targets out of three.

**The Caps Names Things Rule.** Tracked uppercase (`CAPS_LETTER_SPACING`, 0.9) is for labels that
_name_ a thing: `ALL-DAY`, `STARTS`, `NEW EVENT`, weekday heads, control labels. **Never for
content the user wrote.** Caps need air that lower case does not, which is what the tracking is.
**One exception: the tab bar** (#491, owner, 2026-10-04). Four tracked-caps destinations cut off
at 320dp from the first larger text size, and the labels are the only thing naming a destination,
so they are set in sentence case (`Calendar · Tasks · Schedule · Settings`), live one in 700 under
the cord's rule as before. **They grow with the text size together until the widest fills its
tab, and stop together**: the shell measures each title and the room the bar gives it, and caps
all four at the one size that fits. A label is never cut, at any width, face or language.

**The One Clock Rule.** `00:00` to `23:59`, two digits, never AM/PM, from a single formatter in
`calendar/clock.ts`. Read down a column, `09:00` and `21:00` are the same width and differ in one
glyph, where `9 AM` and `9 PM` differ in a letter at the far end of the reading. It also makes the
hour wheel one column of 24 unambiguous rows instead of a column plus a day period. This is a
product decision, not a locale one — the locale still chooses the digits and the separator.

## Layout

**The board is divided by rules, not by boxes.** Hairlines in `border` separate; one 2dp
`borderStrong` rule closes a header. Rank comes from rule weight.

- **The time grid is 72dp per hour**, chosen against the quarter-hour: fifteen minutes is then
  exactly 18dp, one line of caption text plus its border and padding. Denser and every slot on a
  40-appointment day clips its own label.
- **The hour gutter is 60dp, sized against the heaviest thing in it** — `ALL-DAY` in tracked caps,
  not the clock. Sizing a gutter to its most common label clips the one label naming a whole row.
- **Hour rails are hairlines; every sixth hour is `borderStrong`, and they are drawn _after_ the
  events.** On a 40-appointment day the fills cover every hairline, and a board you cannot find an
  hour on is the state that most needed the hours.
- **One function answers "what rule does this column's leading edge carry"**, and all three bands
  — the date header, the all-day band and the grid body — ask it. A column is a hairline in
  `border`; today is 2dp of `accent`. When the three bands answered separately, the line down a day
  broke in two places at once.
- **Forms are rows divided by hairline rules, and only text entry is boxed.** Boxing every value
  would turn a short form into a grid of cells competing with the grid behind it; a text field is
  the exception because an unboxed one gave no sign of where to type (see Fields and text entry). **Rows have no fixed height**, because Dynamic Type is a commitment and a pinned row
  is the first thing to break under it. A row discloses a **wheel** but does not hold it — see
  the docked plane under Sheet — and opens a **choice list** directly under itself (#350).
- **Settings is an index of five sections, each a screen of its own** (owner, 2026-09-16;
  Accounts added for #165, 2026-09-18): Calendar, Accounts, Notifications, System, Account, in the
  order a person comes looking. Accounts reads a failed connection on the index itself
  (`Google needs attention`), so it is seen without opening the section. The index is a
  `LinkList`, not `Field` rows: a caps name over a reading in the cord is how a _value you change_
  reads here, and the first index built that way did not look like somewhere to press into (owner,
  same day). A link row is the whole-row target, the place in `heading` with its state in muted
  body beneath, and the pager's chevron pointing on, on one `surface` plate inside a hairline. A
  section's header is the board header one level down: a quiet `Settings` with the chevron
  leading, the title, and the 2dp `borderStrong` rule closing it.
- **A wrapping row inside a wrapping row needs `flexShrink: 1`.** React Native defaults a flex
  item to `flexShrink: 0`, so the inner row sizes to its contents and overflows rather than
  wrapping — its own `flexWrap` is never asked to do anything. The board header's pager is that
  row, and at 320dp it put a control off screen.

### Named Rules

**The Target Is Not The Drawing Rule.** The drawn size of a thing and its touch target are two
different measurements. At 72dp per hour a quarter-hour block is 18dp against the 44dp floor
`PRODUCT.md` commits to; growing the block to meet the minimum would draw fifteen minutes as
though they were thirty-seven. The block keeps its true height and carries a **44dp touch band
centred on the drawn box** instead (`time-grid-hit.ts`).

**The floor is each platform's own** (#491, owner, 2026-10-04): `MIN_TARGET` in `tokens.ts` is
**44 on iOS and the web, 48 on Android**, and every target minimum reads it — buttons, rows,
segments, fields, the wheel's rows, the time grid's band. One language, each platform's floor.
Where this file says 44dp of a target, read `MIN_TARGET`; drawings do not change with it.

**The Ask, Don't Guess Rule.** Where those bands overlap — short consecutive blocks — the hit test
returns **every** candidate rather than the nearest one, and a picker sheet asks which was meant.
Resolving silently would open the wrong event on a stacked morning and give the user no way to
tell that it had. Asking costs one tap and is never wrong. Lanes disambiguate horizontally first,
so a busy day is ambiguous only where blocks genuinely stack.

**The Cell Is The Target Rule.** In the month view the whole cell opens the day, and a chip inside
it is not a target. A chip is one caption line in a cell barely above the minimum; giving each its
own band is the conflict `time-grid-hit.ts` exists to resolve, with none of the room that file has
to resolve it in. Lead and trail cells are targets too — a day is reachable without paging to its
month first.

## Elevation & Depth

**There are no shadows in Kairos, and no elevation model.** Depth is carried by three things and
nothing else: **rule weight** (a hairline separates, a 2dp `borderStrong` rule closes), **ground**
(`surface` over `background`, `surfaceMuted` receding), and the **scrim** under a modal.

A sheet rises over the board rather than replacing it, because what is being edited sits on a grid
the user is still reading. Its top edge is closed with the board header's own 2dp `borderStrong`
rule — never a shadow, which would be invisible on the night bench anyway.

`scrim` is the one place an opacity is not a contrast risk, because nothing is set on it. It is
still a **token rather than a hardcoded black**: black over the night bench's `#0F0F11` is very
nearly no scrim at all, and a surface that does not visibly recede leaves the user unsure which
layer their next tap reaches.

### Named Rules

**The Flat-Except-Under-Load Rule.** No gradients, no glass, no drop shadows, no tonal elevation.
The single exception is the **wash along a loaded member** — `field` at the anchored end to
`fieldLift` where the load comes off — which appears on the primary button and nowhere else. That
is what keeps it structural rather than decorative. It is forked by platform because it must be:
React Native draws gradients through `experimental_backgroundImage`, `react-native-web` compiles
ordinary CSS `backgroundImage`, and neither target understands the other's key.

**The Disabled Recedes Rule.** A disabled control drops to `surfaceMuted` with muted ink rather
than dimming its fill. A saturated plate at 40% opacity reads as a rendering fault, not as
unavailable — and slack is a state in this world, with a ground of its own.

## Shapes

**Machined, not squared off.** A rod is turned on a lathe and terminates in a radius; a cord loops
through a collar. So the corners are generous — `sm` 6, `md` 12, `lg` 20 — and `pill` (999) is not
a decorative extreme. **It is the end cap, and it is what a pressable member is shaped like:** the
primary and quiet buttons, the switch track and knob, the node collar around today.

Three silhouettes recur and each carries meaning:

- **The plate** — a radiused, washed, filled rectangle with end caps. A loaded member. Pressable.
- **The cord** — a line anchored at a **node** (an 8dp disc where it meets the gutter, 4dp where
  it meets an appointment). Never fillable, never pressable.
- **The collar** — a **ring**, not a filled disc, because the cord loops through a collar. It
  marks today's date. A solid blue chip would be a third fill in a world whose rule is that the
  blue is never a ground, as well as being the marker every stock calendar draws. The ring is
  sized from the type it holds, so the OS font scale grows the collar instead of clipping it.

**An event block carries one rule and no border.** Its calendar's colour is stated at its top
edge, 3dp, at full strength — the edge where it starts, and the only rule a block owns. Boxing
every block turned a booking day into a barcode. A block clipped by midnight **loses that edge and
its radius**, which is how a continuing event reads as continuing rather than as one beginning at
00:00. In the month view, where a chip has no duration, the same edge turns to the leading side.

## The mark

**The app icon is the letter K drawn as a structure, because a K already is one.** One upright
member with two struts meeting it at a point is a tensegrity joint with a name — so the mark is
not type set in a box but the world's own three silhouettes doing the work of a letter: a **rod**
for the stem, two **cords** running off it, and a **pin** where they meet. Nothing was invented
for it. The arms are thinner than the stem because a cord is not a rod, and every terminal is
round because a rod is turned on a lathe.

**The joint is drawn by taking ink away.** The first pass put a filled white disc at the junction;
against a white rod it was invisible, and where it crossed the cords it read as an accident. A pin
— a circle of the ground showing through where members meet — is what a truss diagram actually
uses, and it is the same reasoning that makes today's marker a collar rather than a chip: **the
point is marked by an absence, so it can never be mistaken for another filled member.**

**It ships on the bench, not on the plate.** Two palettes were drawn from one geometry. The plate
(a `field` ground, `onField` rod, `onFieldMuted` cords) has the better argument on paper — an app
icon is the most literal loaded member in the product, a plate you press — and it is also the
thing every calendar app already ships: a saturated tile with a white glyph on it. The bench
(`background` ground, `text` rod, `accent` cords, the pin in the ground) is the one that could
only be this product. It is the single place in Kairos where the cord is the loudest thing on
screen, and that is right for a mark whose whole job is to say what the calendar is about. Both
render from `apps/mobile/scripts/build-icons.mjs`; `SHIPPED` is one line.

**What it costs, stated rather than discovered:** a pale mark among saturated ones is quieter on a
home screen, and at favicon size the `accent` cords carry less than they do at 1024. That is the
trade the austerity buys, and it is reversible in a line.

**The mark occupies 55% of its canvas** — inside Android's ~61% adaptive safe circle with room, and
an ordinary inset on iOS. The geometry is source, not an asset: `pnpm icons` redraws every size
from one definition, so the 48px favicon and the 1024px store icon are the same drawing rather
than two that happen to look alike.

## Components

`Text` · `Button` · `Segmented` · `Switch` · `TextField` · `Field` · `LinkList` · `Sheet` · `Notice` ·
`SignInSheet` · `ClearCalendarSheet` ·
`Wheel` · `DateTimeWheels` · `MonthView` · `TimeGridView` · `EventEditor` · `EventPicker` ·
`WorkingHoursPicker` · `AlertList` · `RepeatList` · `ScopeList` · `DefaultAlertsPicker` ·
`CalendarList` · `CalendarColourSheet` · `ColourPalette` · `EventColourList` · `TagList` ·
`AvailabilityGrid` · `TaskRow` · `TaskChip` · `TaskSheet` · `EventTaskList` · `PublishSheet` ·
`PublishedFeed` · `WithdrawFeedSheet`.

### Buttons

- **Shape:** end caps (`radius.pill`), 44dp minimum height, `spacing.md` horizontal padding.
- **Primary:** a loaded member — the plate, washed `field` → `fieldLift`, `onField` ink.
- **Quiet:** an unloaded member — the same shape drawn as a hairline outline, because a member
  carrying nothing is still a member.
- **Danger:** that outline in `danger` ink. Never a filled red plate.
- **Plain:** the way round, not a member — no outline, the same 44dp target and press. Only under a
  loaded plate, for the lesser actions beside it (`Forgot password?`), so a row of them does not read
  as more choices of the plate's weight.
- **Pressed:** ground moves to `fieldPressed`, and the whole control scales to `PRESS_SCALE`
  (0.96) on a **spring** (`stiffness: 420, damping: 18, mass: 0.7`) that overshoots its rest
  length before settling, inside 200ms. **This is the world's signature and the only spring in
  the product.** Under Reduce Motion the scale stops entirely and the ground change carries the
  feedback alone.
- **Disabled:** `surfaceMuted` with muted ink.
- **Icons:** the pager's chevron is the drawn glyph in Kairos — built from two 2dp borders of a
  square turned a quarter, never `‹`/`›`, which are whatever the platform sans makes of them on
  three targets. Their accessible name is the **unit** (`Next week`, `Previous month`), since a
  drawn arrow's only name is the one a reader hears. The same arm, turned down or up, closes each
  of the editor's readings (#350), and `ChoiceMark` draws a choice list's ring and tick the same
  way — drawn, never `○`/`☐`/`✓`. **`Icon` is the set** (owner, 2026-09-29): marks drawn from
  `View` borders in the same 2dp stroke, so the set needs no native module. Its first mark is the
  password's eye, `eye` and `eye-off` (a lens cut from a square turned a quarter, a filled pupil,
  and a bar across for `off`), in `textMuted` and `text` while pressed. **The icons pass** (owner,
  2026-09-30; everything before it is tagged `pre-icon-overhaul`) added `refresh` (three quarters
  of a ring with a head at twelve), `close`, `plus`, `search` (lens up-left, handle down-right),
  `pencil`, `view` (a board in four), `import` / `export` (a tray open at the top, the arrow into
  or out of it) and `feed` (a source and two waves), and **retired the rule that a destination is
  never carried by a mark**. A mark may now stand for a control's whole word — `Button`'s `icon`
  takes any of them, on a 44dp round member (52dp with `large`, for the board's `New`) — and the
  word becomes the name a reader hears, which is never the mark's name but the action:
  `Sync maya@gmail.com now`, not `refresh`. `leading` puts a mark before a word, where the word is
  still needed to say which of three similar things this is (`Import`, `Export`, `Subscribe`).

### Segmented

One connected ruled control divided into cells; the live cell is the loaded member and the
indicator **slides** (200ms, ease-out). A cell's value may be a **number as well as a string**:
the first day of the week is `0` or `1` everywhere else in the product, and making the one
control that sets it speak in `'sunday'` would put a second vocabulary between the setting and
the grid it feeds. The group's `onLayout` reports the **border box** and the
indicator sits inside the border, so a cell is `(groupWidth − 2) / count` — measured naïvely, the
live cell overhung its neighbour by 2dp and WEEK visibly bled into MONTH. State is never colour
alone: the live cell has the field _and_ `aria-selected`.

### Switch

A member that is loaded or slack. On is `field` — the same ground the primary button uses, because
"on" and "act here" are the same idea here. The knob is ink on that ground, so **position carries
the state as well as colour does**, and `role="switch"` carries it for a screen reader. Off is
`surfaceMuted` inside a rule: the same slack treatment a disabled control takes, deliberately,
because an unlit switch and an unavailable control are both "nothing is happening here".

### Fields and text entry

A `Field` is a form row: a tracked-caps name, a value, and a hairline rule closing it — the last
row in a group closes on its own edge instead. **A `TextField` is the one value drawn in a box**
(owner, device pass run 6, 2026-09-16). It used to set its value as bare text on the row, and on
both phones nobody could tell where a field started: an empty password, with no placeholder, was
nothing at all to aim at. The box is 1dp in `textMuted` at `radius.md` with `spacing.md` inside.
`textMuted` rather than `border`, because a hairline that divides sits near 1.6:1, where a
boundary that says "type here" needs 3:1 (WCAG 1.4.11, asserted in `tokens.test.ts`). `md` rather
than the pill, because the pill is a member's end cap and a field is not something you press; it
is the radius the wheels' box already has. **While it is typed into, the box is the cord**: 2dp
`accent`, the padding giving up the extra dp so the text does not move, and the browser's own
focus ring suppressed so there are not two. Disclosures, switches and readings stay unboxed,
which is what keeps a form from becoming a grid of cells. A `TextField` also **knows what kind of
thing it holds** — one `kind` prop rather than
three passthroughs, because the keyboard, the autocapitalisation and the autocorrection always
move together and a caller choosing them separately is a caller who gets two of them right. An
`email` field turns all three off: an address is not a sentence, and a phone capitalising the
first letter of one produces a sign-in that fails with nothing on screen to say why. A one-time
code is not a kind of `TextField` but its own `CodeField` (see SignInSheet) — the one input in the
product that borrows The Tabular Rule, because its reader is checking digits against digits rather
than reading a time. `TextField` also
themes the two browser surfaces a form cannot leave at their defaults: **the caret and selection take the cord** — the closest thing this world has to a live
cursor, and the one place the accent is not about _now_ — and the placeholder takes `textMuted`,
an asserted token, rather than the platform grey that is chosen against a white page and fails on
the night bench.

### Sheet

A modal rising over the board, titled in tracked caps, with actions pinned in a footer below the
scrolling content. The scrim, the system Back button and Escape all dismiss. It takes the device's
bottom safe-area inset as a **prop** rather than reading it — `packages/ui` depends on nothing
native, and pulling `react-native-safe-area-context` in to reach one number would put a native
module behind every component that imports a Button.

**The docked plane.** A **wheel** — Day, Starts, Ends — opens on a plane of its own between the
form and the footer, not inside the row that discloses it; so does the Save/Delete scope question,
which belongs to no row. Choice lists do not (below). Its top edge is closed with the board header's 2dp `borderStrong`
rod — the same rule that closes the sheet itself — so it reads as a second plane rather than as
more form, and it carries a **title naming what it sets** with a quiet `Done` at the far end.

The reason is structural, not stylistic. A picker that opens inside a row makes the form taller
than the 85% the sheet is capped at, and the rows past it fall below an edge nothing can scroll
to: measured at 390x780, an open wheel put ~290dp of form — Ends, Location and Notes — out of
reach until a value was committed to. Docked, the picker takes its space **from** the form rather
than adding to it, and the same measurement reads 0 stranded on both benches.

**Choice lists open in place** (#350, owner 2026-09-28, shaped through Impeccable). Repeat, Alerts,
Tags, Calendar, Colour and Invitees used to dock too, and the owner read them as a dropdown that hid
its choices: the value was blue text with nothing saying it opened, and its list appeared at the
foot of the sheet, often a scroll away from the row. A list is not a wheel — it scrolls with the
form rather than locking it, so nothing is stranded — and it now opens **under its own row**, inside
the row's rule (`Field`'s `below`), with the row scrolled to the top of the sheet. One is open at a
time, and opening one closes a docked wheel. Every reading ends in the pager's chevron turned
**down**, and **up** while open; the old rule that "the value is the control, and a glyph only
repeats the label" is retired with it.

**A choice row's state is a mark, not a plate** (`ChoiceMark`). A **ring** where the answer is one
(Repeat, Calendar, Colour's zero) — the cord around a `field` dot when chosen — and a **square**
where it is one of a set (Alerts, Tags, Invitees) — a `field` plate with a drawn tick. Unchosen,
both are outlined in `textMuted`, which clears 3:1 where the hairline does not. The shape says
which kind of list it is before the press; the row's `radio`/`checkbox` role says it to the ear;
the chosen words go bold — never colour alone (NFR-6). The row itself stays `surface`: washed in
`field`, a column of chosen rows between the form's own rows read as more form. A single choice
closes its list once made; a set stays open while it is ticked, its reading updating above it.
`ChoiceMark` has one other size, **`small`** (#467): the square at a caption line's height, 12dp
with a 1.5dp stroke and a 3dp radius, for a task chip on the board. Any thinner and the outline
falls under 3:1 against the band.

**A notice docks below the plane and above the footer.** Fixed, for the reason the footer is:
a strip offering to undo something is worth nothing if the form it reports on can scroll it out
of sight. It draws its own rod, so the slot adds no rule — two would read as an empty band.

Two things follow. Every fixed part of the sheet is `flexShrink: 0` and **only the form yields**:
the column is over its cap by design, so left to itself it takes the loss from all of them, which
clipped the title's descenders and would squash a 220dp wheel. And the system Back button and
Escape close the plane before the sheet — a Back that discards a half-typed event because the
user was looking at a wheel is the worst outcome this screen has.

**It rides the keyboard** (#96). The sign-in sheet was the first modal with a text field in it, and
on a phone the keyboard covered the field, its action and the Google route together. The sheet's
bottom edge now sits on the keyboard, and the column follows the same rule as a docked plane:
**only the form yields**. The notice and the footer stay pinned directly above the keys, because a
strip saying where a link went and a Cancel are worth nothing below them. **The 85% cap gives way
while the keyboard is up.** The cap exists to keep the board legible, and with the keyboard up
the board is already covered, so holding that room back only takes it from the field being typed
into. The sheet fills what is left above the keys, less the status bar (`topInset`, passed in
for `bottomInset`'s reason) and a step of air. A window the OS has already shrunk for the keyboard
is not lifted a second time. iOS moves the sheet with the keyboard's own curve, and Android follows
in one step the way its own sheets do. It belongs to `Sheet` and not to a screen, so every later
sheet with a field in it (the editor already has three) inherits it.

### SignInSheet

The sheet that signs somebody in (FR-1), reached from the Settings account row.

**The switch says what the reader is doing, not how** (owner, 2026-09-16, from the dogfood build).
The first password design switched `Password | Email link` and put `Sign in with password`,
`Create an account` and `Forgot or never set a password?` under one form as three equal quiet
outlines, with Google a fourth below them. On the phone it read as crowded, and signing in and
signing up sharing one form was the confusing part. Now `Sign in | Create account` is the
`Segmented` under the title `ACCOUNT`, and **each side loads exactly one plate**: the action its
form exists for — `Sign in with password`, `Create account`, `Continue with this code`, or
`Set password and sign in`. The ways round sit beneath it as `plain` buttons, side by side and
wrapping on a narrow phone: `Forgot password?` and `Email me a code` on the sign-in side.
Google stays a quiet outline below a hairline on both sides, so switching never hides a way in and
the plate never lands on a provider. **On an iPhone, Apple's button sits first under that hairline**
(#163, owner 2026-09-23), at Google's 44dp height with end caps, reading `Continue with Apple`. The
App Store asks for Apple as an equal option wherever Google is offered, and no smaller. It is
**Apple's own native control**, not one drawn in this world, which puts Apple's logo beside a
set drawn here. That is the one glyph the platform requires, and the only one Kairos did not draw.
It is white with an outline on the day bench, the equal of Google's quiet outline, and solid white
on the night bench, the only style Apple allows on a dark ground, so at night it outweighs Google.
`packages/ui` depends on nothing native, so the sheet takes it as an `apple` slot the app fills
(`apps/mobile/src/auth/apple-button.tsx`) only where Apple is available. Android, the web and an
old iPhone draw Google alone. The native control cannot be drawn disabled, so a press while
another way in is working is ignored rather than shown as unavailable. The caption shrank to one sentence:
`Without an account, the calendar stays on this device.` The password box carries an **eye at
its end, inside the outline** (`PasswordField`, owner's P2 dogfood find, 2026-09-29): a `Show`
pill beside it took its width, so the password was shorter than the address above it. The box is
now the full row, like every other; the text stops 44dp short of the eye, which is a 44dp target
named `Show password`/`Hide password`, open while hidden and struck through while shown.

**A mail swaps rows rather than growing a column of buttons.** `Email me a code` sends at once
(the address is the only thing it needs) and the sign-in side becomes `CODE FROM THE MAIL` with
`Continue with this code`, `Send another code` and `Use a password`. A reset shows the code, then
`NEW PASSWORD` (the code arrives first), with `Send another code` and `Back to sign in`. On the
create side, the confirmation grows the code row under the password the account was made with.
A refused link reopens the sheet on the code row, because the code from that same mail is the
likeliest way through. An account made by code or Google gets its first password from
`Forgot password?`, or from Settings' `PASSWORD` row (`PasswordSheet`: one field with the eye, no
confirm field, since the eye does that job better). The row's control is `Change password` on an
account that has one and `Set password` on one that does not (owner, 2026-09-16), answered by
`has_password()` (`0004`); until that answers, or on a database without it, it says `Set password`,
which still works because a new password replaces any there was.

**It is a sheet because signing in is a self-contained task**, which is what this world's
modality is for. It is also the only construction that keeps a text input, two actions and a
transient "check your mail" state off a Settings screen whose every other row is a reading.

**The code is eight drawn slots over one real field** (owner, 2026-09-15, from the dogfood build).
The first design was one bare field with no placeholder, on the argument that the length is a
project setting and slots sized to it would break the day it changed. On the phone that row did not
read as somewhere to type at all. So `CodeField` draws **eight evenly spaced underscores** in
`title`-size tabular figures — muted ink when empty, `text` once a digit fills one, and the cord on
the next slot to fill while the field has focus, standing in for the caret it hides. The slots are
`aria-hidden`; over them lies **one** `TextInput` at zero opacity (not transparent text: Android
draws composing digits in the keyboard's own ink, so the dogfood phone showed each digit twice), so
the number pad,
`one-time-code` autofill, a paste of the whole code and a screen reader hearing a single field all
still work — the things a field per digit breaks. It keeps digits only, stops at eight, and
`Continue with this code` waits for all eight. **The cost is the one the first design named:** the
length lives in `CODE_LENGTH` in `SignInSheet.tsx`, and changing Supabase's OTP length means
changing it there too. No slot grouping (`4 · 4` was offered and declined).

**An address is checked before a link goes to it.** A malformed one says
`“you@gmial” isn’t a complete email address.`; a domain that does not exist, or declares it takes
no mail, says `Nothing at gmial.con can receive mail. Check the address for a typo.` Both are the
failure configuration of the strip — the recovery is the address field directly above. A lookup
that cannot run (offline) says nothing and the link goes as before: a phone without DNS is not a
mistyped address.

**The strip lost its `Send again`.** It was always a second copy of the button above it, and once
that button reads `Send another link` in as many words, two controls for one action twenty pixels
apart is a reader working out whether they do the same thing — the rule the failure configuration
has followed from the start. The code's own control is `Continue with this code` and not `Sign in`,
because `Sign in` is what the Settings row that opened the sheet is called: one accessible name for
the thing that opens a form and the thing that submits it is the kind of collision NFR-6 exists to
catch.

The strip above the footer is the `Notice`, in both of its configurations and never in both at
once: a failure states what went wrong in `danger` ink **with no action on it**, because both ways
to try again are the two buttons directly above and a Retry there could not say which it meant; a
sent link is the quiet one, and it **names the address it went to**, because the commonest failure
of a magic link is that it went somewhere the reader did not mean and only they can see that. It
names the code too, and deliberately does **not** say where the row is — the strip docks below the
form, so "below" would point the wrong way and the row's own label already says what it holds.

**Nothing here gates the calendar.** The sheet dismisses to a working local calendar in every
state, including the ones where signing in failed — anonymous local-only use is a supported way to
run Kairos, not a consolation for people who could not get in. The address is held by the caller
rather than by the sheet, so a stray dismissal does not throw away what was typed: correcting a
mistyped address means opening the sheet again, and it has to still be there.

**A session closes the sheet, and the shell says so** (#95). Each route used to close the sheet on
its own answer, which left the magic link out, because a link reaches the app through a deep link
rather than through anything the sheet called. On the device, a sign-in that worked left the form
sitting over an account that was already signed in. Now the session itself closes the sheet,
whichever route produced it.

**The closed sheet was not enough on its own, and the first design said it would be.** The
argument was that the sheet closes onto a row now reading the address, and that the change is the
answer — but it is a change to a row nobody was looking at, and on the device a sign-in that
worked and a sheet dismissed by a stray press looked identical. So the shell's strip states it,
in the **quiet** configuration: `Signed in as you@example.com.` It names the address because that
is the one part of a sign-in only the reader can check — the commonest way a magic link goes wrong
is that it went somewhere they did not mean. Its action is `Dismiss`, because a sentence about
something that already worked has nothing else to offer.

**It has a lifetime without having a clock**, which is what kept it inside `Notice`'s rule: it is
taken away by being read, and by the account leaving, and neither is a timer. A failure always
wins the slot ahead of it — a calendar that did not reach the disk cannot wait and a sentence
about something that worked can — and it is still there when the failure clears. For the Account
row to be where the reader lands, **a link now lands on Settings rather than the board.** Settings is where signing in started, and landing on the calendar made a link
that worked and a link that failed look identical. **A refused link reopens the sheet** with the
reason in its failure strip, because both ways to try again (another link, or the code from the
same mail) are on that sheet, and a shell-level strip would only have sent the reader looking for
them.

### CalendarList and CalendarEditSheet

An account's calendars, in the second group of Settings' Calendar screen (FR-13, owner
2026-09-16). The group is **absent** where there are no calendar rows — a signed-out phone and the
web target — rather than a row about a feature they cannot use.

**A row cannot be a `Field`**, because a calendar's name is the person's own words and caps are
never for those. Each row is a 3dp mark in the calendar's colour, one body line tall like a month
chip's leading edge; the name in body text, wrapping, and after a mirrored calendar's name its
provider in brackets and muted ink — `Work (Google)`, `(Outlook)`, `(Apple)` — the app's words
beside the person's (owner, 2026-09-30, #385: in words, because the providers' own marks are not
licensed for this); a **pencil** (the icons pass, owner,
2026-09-30, #385) that opens the calendar's edit sheet and names its colour to a reader —
`Edit Personal, colour Blue`, or `Custom` for a provider's colour off the palette — replacing the
colour's name drawn as a quiet button (2026-09-16), which could not say "rename"; and a switch,
`Show Personal`. A calendar somebody made ends in an **X** — `close` in `danger` ink on a ruled
danger member, `Delete Test` to a reader — which opens a confirmation naming the calendar and its
event count (`Delete Test and 3 events`); the rows without one are explained under the list as a
rule (`A calendar you make can be deleted from its row. Personal is your account's own calendar,
so it stays.`). The group is headed `Calendars` in `heading`, with a quiet **+** (`New calendar`)
at its end: what adds to a list sits on the list's head (#385). Hidden is the switch and the name
in muted ink. The caption says the one thing nobody
could guess: `Hidden calendars leave the board and search, and still send their alerts.`

**A name two calendars share is not a name** (#250). Two connected accounts each with a `Work`
drew as two identical rows — and, worse, as two identical `Show Work` switches and two identical
colour buttons, which is `Disconnect Google` twice, the defect `AccountList` already answers by
leading with the account's address. Such a row gains a second line underneath the name saying which
account it belongs to — the address, the provider where an account has no address, or `Kairos` for
one the account holds itself — in muted body, the way `LinkList` puts a reading under a section.
**Every control on the row carries it too**, in the accessible name: a row whose reading is
unambiguous and whose controls are not has only moved the problem one step. The colour mark is not
one of these channels; a colour is not a name (NFR-6).

**Only a repeated name earns that line.** `Google` under all ten of an account's calendars says
nothing nine times to answer a question about two, and the editor's picker — which draws the same
rule from the same helper (`repeatedNames`) — is a plane somebody chooses quickly on. The one case
it cannot answer is two calendars with one name **inside one account**, which the provider allows
and which nothing on the wire tells apart.

**The sheet** is titled `EDIT CALENDAR`. For a calendar made in the app (ADR-019) it leads with a
`Name` field, committed when the sheet closes rather than per key, and says before it happens that
an emptied name keeps the old one; for any other it reads `Personal · Blue` in words and says
`Only a calendar made in Kairos can be renamed.` Either way the colour is named in words, and the
palette is laid out in
five even columns: 26dp discs in 44dp `radio` targets, the chosen one wearing a 2dp collar in the
cord, the ring that marks today. A press applies at once, so the board behind is already redrawn,
and `Done` commits nothing. An off-palette colour leads the grid as `Current colour` until another
is chosen. The grid is `ColourPalette`, the one component the editor's Colour plane also draws, so a
calendar and an event can never be offered different colours.

### An event's own colour and tags (EventColourList, TagList)

FR-13's per-event half (ADR-010, owner 2026-09-17). **What the event is filed as closes the editor**:
a third group under its own hairline, after Location and Notes, because `COLOUR` and `TAGS` answer
neither "when" nor "what happens there" but "what kind of thing this is". Both rows open their
choices in place like Repeat and Alerts (#350). The Colour row's reading is the colour's **name** in the cord
(`Calendar colour`, `Green`, `Custom`) with a 14dp swatch before it — a swatch carries no type, and
the word beside it is the state (NFR-6). The Tags row reads the tags themselves, or `None`.

**The Calendar list has no zero and no unhighlighted state** (#236, then #248). The row reads the
calendar the event is in, and for a new event the calendar it _will_ be in — the editor is told
which one the store would fall back to, and highlights it exactly as it highlights an existing
event's. It used to read the literal word `Default` and highlight nothing, so a new event's
calendar was on screen nowhere while the event landed in a real calendar all the same. `Default`
survives for the one case it was always right about: nothing has replicated yet, so naming a
calendar would be a guess the save would then contradict.

**The Colour list is the palette with a zero.** `Calendar colour` is a row in `RepeatList`'s group
above the ten discs, its ring chosen when the event has no colour of its own, with a disc showing which colour
the calendar's is. It is a row and not an eleventh disc because it is not a colour but "follow the
calendar": a disc in Blue beside the palette's Blue would be two identical choices that mean
different things. Choosing moves the draft's drawn colour with it, so the store is left
nothing to work out about a calendar it may not know.

**The Tags list is `AlertList`'s construction**, because tags are a set: 44dp checkbox rows, a
chosen row ticked, `None` the zero under the rod. The rows are **every tag the calendar
already uses**, so filing a second paper under `Exam` is a press rather than a retyping that comes
out `Exams`. A new tag is typed into the boxed field **above** the list — the first thing under the
row, however many tags there are — and added when the field is committed (return, or leaving it),
so there is no Add button to find. Tags are the person's own words, so never caps.

**Both rows are absent on an account's calendar** until `event` has the columns (#189):
`canColourAndTag` hides them and, like `canAlarm`, never touches what the event carries.

**Where tags are drawn:** in `EventRow`'s muted line, after the place (`Hall B · Exam, Maths`).
A time-grid block and a month chip have no room, so they say the tags to a screen reader
(`tagged Exam, Maths`) and draw nothing. An event's own colour is drawn exactly where a calendar's
is — the 3dp edge — because it is the same fact about the event, chosen closer to it.

### ClearCalendarSheet

The one control in Kairos that deletes everything at once (owner, 2026-09-16), and so the one that
asks. It is reached from the **last** group of Settings' Account screen — an `EVENTS` row reading the count
(`46 events`, muted `No events`) beside a `danger` `Clear calendar`, disabled when there is
nothing to clear — because the bottom of a settings screen is where a phone keeps the control that
throws something away. The row deletes nothing itself; it opens the sheet.

**The action names the number:** `Delete 46 events`, `danger`, in the footer beside `Cancel` where
the editor keeps its own Delete. A button that says what it does, with the count the reader can
check against the calendar they think they have, is the only confirmation that is not a reflex
press. **The one sentence says where they go from**, because that is the part nobody can see: this
phone, this browser, the account and every device signed in to it, or — on a signed-out phone
still holding an account (#106) — here now and from the account at its next sign-in here. Each
ends `It cannot be undone.` There is no undo: the confirmation is the protection, and an undo
strip would have to hold 46 deletions against a sync queue that has already sent them. Afterwards
the shell strip says `Deleted 46 events.` in the quiet configuration.

### AccountList and DisconnectSheet

**A row leads with the address the account is signed in as**, not with its provider (#211/#237).
Two Google accounts drawn as `Google` and `Google` name neither, and telling them apart is the
whole reason the address reached the client. So the heading is `maya@gmail.com`, and the provider
folds into the muted reading below it as the first of the things the account brings, on the same
`·` the calendars already use: `Google · Work · Birthdays`. The provider is still stated — a
person has to know what kind of account it is, and NFR-6 forbids leaning on anything a colour
carries alone — it is just no longer the thing doing the distinguishing.

**A connection with no address falls back to its provider and drops it from the reading**, which
is exactly the row this was before the address existed: `Google` over `Work · Birthdays`. That is
the pre-`0008` row and the provider that gives no address of its own (#158), and neither should
render a blank line where a name goes. An account with nothing yet reads `Google · No calendars
yet`.

**A failed account replaces the reading, not the heading.** The address stays where it is and the
muted line becomes `Sign in again to keep syncing` or `Last sync failed` in danger ink, with the
controls changing to the way out. What went wrong is the thing that changed, so it is the thing
that moves.

**Every control names its account by that same address** — `Disconnect maya@gmail.com` to a
screen reader, `Disconnect` on screen. Two rows of identically-named buttons is the failure this
is written against, and it is the one a screen reader hits hardest.

**`Add another Google account` is `quiet`; the first `Connect Google` is loaded.** With nothing
connected, connecting is the screen's only work and takes the loaded member. With an account
already listed, the screen's work is the accounts above it, and a second loaded button would
argue with them for the same weight. The lead sentence explaining what connecting Google is for
goes at the same time: it is an answer to a question only the empty screen asks.

**`DisconnectSheet` names the provider in its title and the account in its sentence.** A long
address in a 22px title wraps or truncates, and truncating the one word saying which account is
going is the worst place in the sheet to lose it; the sentence has the room. The sentence says
the calendars are **removed from the board**, because #212 made disconnecting delete them rather
than leave them unsynced — the sentence that promised they would stay was written before the
server stopped keeping them, and a promise about losing events off the board is the part a reader
is actually weighing.

### Notice

A strip that says what just happened and offers the one action that answers it: a sentence, a
quiet button, and the 2dp `borderStrong` rod closing its top edge — the same rule that closes the
sheet and the board header, so it reads as a plane arriving rather than as a card floating. There
are no shadows here to float with, and a bordered box would be the barcode the event blocks were
kept out of.

**One component, two configurations, and they were designed together on purpose.** The NFR-9
write failure and FR-12's parse undo are the same shape — something happened, here is the way
back — and building them separately would have produced two strips that drifted apart. What
differs is ink and lifetime, and nothing else:

|           | **Failure** (NFR-9)                             | **Quiet** (FR-12, #95)                              |
| --------- | ----------------------------------------------- | --------------------------------------------------- |
| Says      | a write did not land                            | a sentence was read; an account was signed in       |
| Ink       | `danger` — **stated, never a filled red plate** | ordinary `text`                                     |
| Lives on  | the shell, above the tab bar                    | the editor sheet, or the shell's own slot           |
| Ends when | a retry succeeds                                | the draft moves on; it is read, or stops being true |
| Announced | assertively, `role="alert"`                     | politely                                            |

**One slot at the shell, and a failure always has it** (#95). The quiet sentence a sign-in puts
there is drawn only when nothing has failed; it is not lost meanwhile, and it is still there when
the failure clears. It is a field beside the failures rather than a sixth `NoticeSource`, because
the sources are an ordered list of things that cost the user something, drawn in one red tone —
putting "you are signed in" in that list would have given it both.

**Lifetime is deliberately not a prop.** Neither configuration measures a clock, so there is no
`dismissAfterMs` to get wrong: the failure waits for a write to succeed, and the undo waits for
the draft to change. A countdown would have been a guess at how long someone reads five rewritten
rows for — and a strip that outlived the next edit would offer to discard that edit too, silently.

**It never dismisses itself on a tap elsewhere**, which is the toast behaviour NFR-9 exists to
rule out: unsaved data does not stop being unsaved because the user looked at something else.

**A refused sync connection is a failure notice, and being offline is not** (#117). Offline is an
ordinary state for a calendar that works offline, and Settings already says so, muted, as `Waiting
to sync`. A connection the account keeps refusing looks exactly the same there while nothing will
ever sync, so it gets the strip: `This phone can't sync with your account right now. Your changes
are kept on this device.` The second sentence is there because nothing is lost, and saying so is
what keeps the red ink honest. Its action is `Dismiss`, like a discarded upload's, because PowerSync
is already retrying and a Retry would be a button that does nothing. It clears itself when a
connection succeeds, and once dismissed it does not return until a connection has worked and been
refused again. It speaks after a calendar that did not reach the device, which is the one actually
at risk.

**A clash is the quiet configuration's third sentence** (FR-2, #165, owner 2026-09-17). An event
overlapping another says so on the editor's strip — `Overlaps Standup, 10:00 – 10:30.` — because
the sheet where the times are being set is the one place a reader can act on it, and because an
overlap is **often deliberate**: two things really are booked at once, so it is stated and never
refused, and Save is not blocked. It carries **no action**, since the way out of it is the Starts
and Ends rows directly above and a `Retry` there could not say which it meant. More than one clash
is `, and 2 more` for the eye and every one of them named for the ear (`spoken`, the `Disclosure`
row's construction), because the strip is one line above a pinned footer at 390dp.

**The editor's slot has an order, and each step of it is a lifetime.** The FR-12 undo speaks first
while it lives — it is the only one with a deadline. The clash speaks next: it is about the edit in
hand and changes with every spin of a wheel. The permission strip last: a standing fact about the
phone, still true on the next render and on the next event.

The failure is red **and** an alert **and** a sentence, because state is never colour alone
(NFR-6). The quiet one takes no colour at all — a blue or red strip after an action that _worked_
would teach the reader to see the ink as alarm and then be wrong most of the time.

### Wheel (signature component)

One column of a picker: a list scrolled so the value rests under a band, five rows visible, 44dp
per row, 220dp tall, with blank padding rows so the first and last values can reach the middle.

- **44dp rows because every row is also a tap target.** A wheel that can only be spun is a wheel a
  screen reader cannot use.
- Rows fade and scale toward the edges (to 0.82) and are masked back into the paper, so the band
  is the reading and the rest is context.
- **Two columns that make one value face each other** — an hour and its minute, `align: 'end'` and
  `align: 'start'` — so they read as a clock rather than as two lists. A date's three columns are
  each their own field and stay centred.
- **A column whose values are a cycle has no ends** (`loop`): `00` is the row after `59` and after
  `23`, because a clock face has no seam and the control that sets one should not either — 23:50
  from 00:10 is otherwise a reversal and a spin the whole column back. Only the hour and minute
  columns loop. The date's three and the working day's two have real ends, and a wheel that
  pretends otherwise is a wheel that can be left resting on a day that does not exist.
- **Why a wheel and not the stepper it replaced:** stepping was set to the quarter-hour because a
  step has to be worth a press, which made every other minute unreachable and a date three weeks
  out thirty presses away.
- **Why not the platform picker:** it is a native module, and Kairos ships one component tree to
  iOS, Android _and_ web (ADR-004). This is built from a `ScrollView`, which all three have.
- The web target never emits `onMomentumScrollEnd`, so **stillness is the settle signal** both
  targets share (140ms).

### MonthView

A cell is the target and its chips are not. Today takes the same node collar the week board uses,
so one device means today everywhere. **A pressed cell is stated as a rule, not a ground:** the
cell already carries `surface`, `surfaceMuted` and today's treatment, so a pressed ground would
need a fourth, fifth and sixth value for one interaction. Instead the press draws the board
header's own 2dp `borderStrong` rule inset over the cell — one treatment that reads identically
over every ground, and an overlay rather than the cell's own border, so the day number does not
shift 2dp under the finger.

**Density is a mode of the view, not of a cell.** `compact` divides the height it has between six
equal rows and collapses a busy day to at most three chips plus a `+N more` line; `full` — FR-4's named
requirement and one of the six competitor complaints in SSD §4 — measures each week by its busiest
day and scrolls. A month where some rows scrolled and others did not would be six little lists
rather than a month. The two are **two complete styles, one chosen**, never one laid over the
other: merged, they set `flex` twice, and `react-native-web` compiles each shorthand into its own
atomic class — the losing one kept `flex-basis: 0`, every row measured 88dp whatever was in it, and
the chips a busy day could not fit were painted outside the grid, over the tab bar.

**A compact cell measures the room under its date** (#467). Six equal rows on a phone hold fewer
lines than three chips and a count, and drawing them anyway clipped the last line and the
`+N more` with it, so whatever was counted there vanished without trace. So a cell draws every item
when they all fit, and otherwise as many as leave one line for the count — what fits, less one,
then `+N more` — capped at three (`shownInCell`). The count is one line and counted as one: below
about 50dp, where `+N more` would wrap, it stands alone as `+N`, and the cell's name says the
events and tasks in words. **Events come first, then tasks, open tasks before done ones**; a task
counts towards `+N more` like an event. Unmeasured (the first frame) it is the cap alone, and the
cell's clip is a backstop for a font scale the estimate under-reads, never the plan.

Titles still clip to one line at full density. The mode promises every _event_, not every full
title: a cell is a seventh of the screen, and the day view one press away is where a title is read.

**The week-number gutter (FR-15) sits outside the ruled grid.** When the setting is on, a fixed
26dp column of muted caption figures runs down the leading edge under a `WK` head — no border, no
ground of its own, because it is a reading _about_ a row rather than a cell _of_ one, and a
bordered eighth column would make the month eight days wide at a glance. It is the same recessive
treatment the hour rail takes on the board: read when it is looked for, gone when it is not. The
gutter is sized and the seven day columns are flexed, so they divide what is left and stay equal
to each other — 52dp instead of 55dp on a 390dp phone. The number is **ISO 8601**, taken from each
row's Monday whichever day the row starts on: a Sunday-start row opens on a day belonging to the
week that has just ended, so numbering by the row's first cell would be a week early all month.
The month is the only view that gets one — its rows _are_ weeks, where the year's 20dp cells have
no room and the board header already carries the range and the zone.

### TimeGridView (signature component)

The board, and where the world's thesis is actually drawn.

- **The slack cord** — the free time between two appointments, drawn as a line between two 4dp
  nodes at 45% of `borderStrong`. It states the structure without competing with it, is drawn
  _before_ the blocks so a member always sits over its own cord ends, and is not drawn at all
  below 30 minutes, where the line is shorter than the nodes at its ends and reads as a smudge.
  It carries **no reading of its own**: labelling every gap is a different feature (D-4's true
  free time), and a board that labels every empty stretch is a board nobody can scan.
- **The now rail** — the cord drawn across the day at the current minute, anchored at an 8dp node
  in the gutter. **There is no continuous animation, deliberately.** The rail steps on the wall
  clock's minute boundary and nothing else on the board moves; this world's motion is the give a
  member has under load, and that lives on the controls, where a press asked for it.
- **The all-day chip is a button**, reporting through the same handler a timed block does, at 24dp
  with no `hitSlop` — slop on stacked chips would silently resolve between them, which is the
  ambiguity the hit test exists to _ask_ about, in a band with no room to ask.

**A column header opens its day, and its press is a ground rather than a rule.** The month view
already teaches that pressing a date opens it (The Cell Is The Target Rule); a week whose headers
ignored that taught the opposite one screen later.

**`MonthView`'s inset-rule press does not transfer here, and the reason is the point.** That cell
states a press as a rule _because it already carries three grounds_ — `surface`, `surfaceMuted`
and today's own treatment — so a pressed ground would have needed a fourth. A column header
carries exactly one: the header band's `surface`, and today has no ground at all (The No Tint
Behind Today Rule). A second ground is unambiguous here, and `surfaceMuted` is already what an
unchosen `AlertList` row takes under a finger — an established treatment, not a new one. An inset
rule would also be the wrong mark on a ~47dp cell that already carries today's 2dp accent cord
down its leading edge and the collar ring around its date: it would collide with both, and boxes
are not how this world divides anything.

The header is a target **only where it means something**. A one-column grid already _is_ the day
view, so its header stays inert — a target that invites a press and answers with silence is worse
than no target.

### EventPicker

The sheet that resolves an ambiguous tap into one event. It exists because the hit test refuses to
guess; it is the visible half of The Ask, Don't Guess Rule.

### EventRow

**One row, two screens.** Search results and the agenda are the same component, not two that look
alike — a list of events is one object in this product, and two implementations would drift into
two answers on screens one tap apart.

A hairline-divided row rather than a card: the world divides by rules, and a scroll of bordered
cards reads as a grid of cells. The calendar's colour is a 3dp leading edge and nowhere else (The
Borrowed Colour Rule), the time is tabular and never yields to the title, and pressed is the 2dp
`borderStrong` overlay the month cell established. The muted line under the title carries the place
and the tags together (`Hall B · Exam, Maths`), because both describe the event rather than time it
and a second caption line would double the height of a list of short rows. The trailing caption is the row's one variable:
search carries the day there because its results run across weeks, and the agenda leaves it out
because the head above has already said the date.

### AgendaView

The month as a list. **A day with nothing on it is not drawn** — that is the whole difference
between this and the grid beside it: a grid draws time and lets emptiness show, a list draws
what is on a day. A day with only tasks due on it has something on it, and is drawn, its tasks
before its events (#467). Heads carry the date and a tabular count at the far end, the search screen's own group
head. Today's head carries the cord.

### YearView

Twelve mini-months, **two across rather than the conventional three**. Three does not survive
measurement: at 320dp it leaves a cell about 13dp wide and two tabular digits need about 12 before
the cord is drawn beside them. A year view whose dates are illegible has kept the convention and
lost the reading.

**A month is the target; a day is not** — a 20dp cell is under half the 44dp floor, so pressing one
could only be a guess. This is The Cell Is The Target Rule one level up: the year hands off to the
month, where every day is reachable. Two marks on two edges so they never compete: a hairline under
a day that has anything on it, the accent cord beside today. The year says _whether_ a day is
spoken for and never how much.

### ViewPicker (the switcher)

**Six named views do not fit a segmented control.** At 390dp a sixth of the control row is about
55dp and `AGENDA` in tracked caps does not go in it. The alternatives each break something real: a
segmented control is one connected object with no two-row shape, a switcher that scrolls stops
answering "what else is there" at a glance, and a `More` bucket invents a hierarchy no user could
state. So the row **discloses** its picker and does not hold it — the construction the editor's
date rows already use.

The control is the **view mark** (a board in four, `textMuted`) and then the live view's name with a
**down arm after it** (the icons pass, owner, 2026-09-30, #385; it read the word `VIEW` before). The
mark in front is what makes it a state rather than an action, and the arm says it opens a menu;
the ear hears `View, Week`. The live row carries the cord; every other row is a plain ruled row. **Month density
lives on this plane, under Month**, because it is a property of one view and belongs beside the
control that chooses that view — FR-4's "explicit show-everything mode", reachable at the moment
the user is thinking about months and costing nothing on a control row already measured as full.
Changing it closes the plane, because the point of the press is to see the month it produces.
`Done tasks: Show / Hide` sits after the six views rather than under one of them (#467), because it
belongs to the whole board — see Tasks.

Replacing the segmented control gave the pager its whole row back: at 320dp the control row now
holds the view mark, the switcher and all three pager members on one line for the shorter view
names.

### Back up a level (the board header)

**Owner, 2026-09-15, from dogfooding, on Apple Calendar's model.** The board already drilled down
(a month in the year, a date in the month, a column header in the week), and the only way up
was the switcher's plane, two presses away. A quiet member now sits on **its own line above the
title**, left-aligned, reading the level it goes to: `‹ WEEK OF 14 SEP` from a day or 3 days,
`‹ SEPTEMBER` from a week, `‹ 2026` from a month or the agenda. The year has nothing above it, so
the line is not drawn and the header is one control shorter there. Its accessible name is
`Back to …`.

- **A fixed ladder, not a history.** The button says the same thing however the board got there,
  and the cold-start week can still climb.
- **The arm comes before the word** (`Button`'s `leading`). The arm is the pager's own drawn
  chevron, allowed for the same reason: it says direction, not destination. The gap is the full
  8dp step, because the arm's centring nudge had it touching the word at 4dp.
- **A week goes up to the month holding its fourth day**, so 28 Sep – 4 Oct climbs to October.
- **Not on the title row**, which already wraps at 390dp with Search and New; **not on the control
  row**, where it would be a second left chevron beside `Previous`.
- **Search and New, at the title row's end, are marks** (the icons pass, owner, 2026-09-30, #385):
  a magnifier on a quiet member, and a large **+** on the loaded plate — 52dp, the one filled
  control in the header and the first thing a thumb should find. Named `Search` and `New event`.
- Android's system back is deliberately left alone.

### WorkingHoursPicker

The sheet that sets the working day (FR-15): **two wheel groups, not one**. A group draws a single
selection band across its columns because a group is one value — an hour and its minute make a
time. A start and an end are two values that happen to sit side by side, so they get a band each
and a name each, and nobody has to work out whether the band under `17` belongs to the same
reading as the one under `09`.

**No docked plane here, deliberately.** The plane exists because a picker opening inside a
scrolling form pushes the rows past it below an edge nothing can scroll to; this sheet has no form
to strand — the two columns are its whole content — so docking would be the construction without
the reason for it. That is the rule read properly rather than an exception to it.

The columns are cut so a wheel cannot be left resting on a day that does not exist: the start
offers `00`–`22`, the end `01`–`23`, and crossing them **carries the other value** rather than
refusing the spin, the way the date wheel carries a 31st into February. A control that snaps back
tells the user they were wrong; one that moves the other end tells them what they asked for.
Whole hours only — a working day does not begin at 09:07, so a minute column would be fifty-nine
wrong answers. `Done` is quiet and commits nothing: the value has been the caller's since the
wheel came to rest.

### AlertList

The one control in Kairos that holds **more than one answer at a time** (FR-6): an event may ask
to be told twice, so the alerts are a list of rows rather than a wheel resting on a value. It
opens under the editor's Alerts row (#350) and, on the Settings sheet, as the default a new event starts
with — one component, because a person setting the default is using the control they will meet
again on the sheet.

**A chosen row is ticked**: `ChoiceMark`'s square, a `field` plate with a drawn tick, at the
row's leading edge, and the words set bold (#350). It used to be the whole row washed in `field`;
opened inside the form, a column of blue plates read as more form. Not the wheel's accent band,
which marks _the_ resting row: two bands stacked on adjacent rows read as one thick rule. State is
the mark's shape, weight and `aria-checked`, never colour alone (NFR-6).

Its rows are the wheel's rows — **44dp, and every one of them a button**, because a picker only a
finger can spin is a picker a screen reader cannot use — and the group **grows the form rather
than scrolling inside it** (#350): a scroller inside the sheet's own is two gestures on one axis,
and eight rows are short.

**What an alert reads is derived from the offset, never from the setting that suggested it.** A
timed event is offered minutes and hours; an all-day one is offered days, each landing at the hour
the working day starts (FR-15) and each **saying that hour out loud** — `On the day, 09:00`. An
all-day event begins at local midnight, so an alert measured plainly against its start would
arrive at 23:45 the night before. The hour comes from the working day only when the list is
_built_: an alert already chosen goes on meaning 09:00 after somebody moves their hours, because
reading it back through the current setting would silently relabel every alert on the calendar.

The editor's row collapses past the first alert into a count — `30 minutes before +1` — so it
stays one line at 390dp, and announces all of them by name, because `+1` is a thing to look at
rather than a thing to hear.

**The list carries its own zero.** `None` is the first row, closed off from the offsets with the
2dp `borderStrong` rod rather than the hairline that divides them — a hairline separates peers,
and "no alerts" is not a peer of "10 minutes before". Its square is ticked exactly when the set is
empty, because **"on" is one idea in this world**: None-is-on must look no different
from ten-minutes-is-on. Pressing it clears the set; pressing it when it already holds is a no-op
that still gives the press its ground.

It is not a tick row among the others — a checkbox that cannot be unticked is a lie about what it
is, and unticking None would have no meaning to give. It is not a `Clear` button either: an action
performs the state without ever showing it, and the invisible state was the whole finding (device
pass, 2026-09-09 — unticking every row had always produced the empty set, and nothing said so).

**The alarm is on the plane, below the list, and is not part of it** (#49). An event may ask to
be told as an _alarm_ rather than as a notification — one flag over the whole set, because "I
cannot miss this" is a fact about the event and a person who wants one alert to sound and another
to whisper is describing two events. It is a **`Switch` in a `Field`**, the shape this world
already uses for a boolean property of the event being edited, four rows above it on All-day; a
tick row would be a second vocabulary for an idea the switch already carries.

It sits _under_ the group rather than in it for two reasons. Every row inside that group is a
time, and they compose — two rows is two alerts — while the alarm composes with nothing, so a row
of its own among them would claim to be a ninth offset. And the group scrolls, so a control
placed inside it could be set and then scrolled out of sight of the thing it changed.

The row behind names it **first**: `Alarm, 10 minutes before +1`. The reading is already collapsed
to fit one line at 390dp and something will clip at the top of the OS font scale, so the order
decides what survives — the tail is a count the ear is given in full anyway, the head is the one
word separating an event that will sound through a silenced phone from one that will not, and an
ellipsis eats the end of a line. It is a clause of the same sentence, never a badge beside it:
this world states rather than amplifies, and a coloured pill saying ALARM would be the barcode the
event blocks were kept out of. **It is never said of an empty set** — `Alarm, None` is neither
English nor true.

**An alarm makes no sound at all: it vibrates, and that is the whole of it.** Six half-second
pulses, finite by design. This is the owner's decision, taken on device-pass run 3 (2026-09-10),
and it replaced a design that rang with the phone's own alarm tone. What was asked for first —
firing into the phone's alarm app with the event's title on it — is not reachable:
`AlarmClock.ACTION_SET_ALARM` takes an hour and a minute but **no date**, so it cannot schedule an
event more than a day out, and an app cannot cancel an alarm it created, which the
cancel-and-replace scheduler requires. The other route to an alarm-app _experience_ is a
full-screen intent, whose permission Google grants by default only to calling and alarm apps and
revokes from calendars. Silence was chosen over both.

**The permission never hides a control** (#97). With notifications denied, the alarm setting used
to be unreachable altogether — so somebody who denied it, set nothing because there was nothing to
set, and granted it later ended with no alarm and no way to have known. **Denying degrades the
delivery, not the preference**: the controls are drawn whatever the phone says, and the flag is
stored either way. It is the same argument `canAlarm` already makes for a platform that cannot
sound an alarm, applied to the one thing that _can_ change while the app is open.

**Turning one on is what asks.** The first alert on an empty set, or the alarm going on, is this
event starting to ask to be told, and that is the moment the OS prompt is worth spending — not the
app's launch, where nobody has asked for anything yet. It fires on the crossing and not on every
change, because a second alert is not a second question. The alarm and the alerts go through one
path, because an event asking for an alarm and an event asking for an alert are the same fact.

**Where the OS will not ask again, the sheet says so and offers the one way out.** `denied` with
`canAskAgain` false means an Allow button would be a control that does nothing, so the editor's
notice slot carries `This phone won't deliver alerts for Kairos. The ones you set here are kept.`
with `Open settings`. It is the **quiet** configuration, not `danger`: nothing failed and nothing
is lost — the alerts are set, stored, and delivered the day the phone is willing, which is what
the second sentence is for, the same way the refused-connection strip says its changes are kept.
Red would teach the reader to see the ink as alarm and then be wrong about their own setting. It
is stated only while the event is actually asking for something, and never on `undetermined`,
where the prompt is already the answer. **The undo has the slot first while it lives** — it is the
one of the two with a deadline, and this one is a standing state still there on the next render.
The permission is re-read on every resume, so a reader who grants it on that screen and comes back
finds the sentence gone rather than having to restart the app.

**A silent alarm is a promise the word does not make, so the interface has to say so** — see the
Settings screen below. This is the one place in Kairos where a control's own name works against
it, and the answer is to state the behaviour rather than to rename the feature: what the switch
means is _"I cannot miss this"_, and vibration is how that is kept.

**It is still a channel of its own, and still native.** A channel is immutable once created — so
what an alarm _is_ cannot be edited, only retired and remade under a new id, which is why the id
is now `event-alarms-v3` and two dead ids are deleted on the way. It stays native for one field:
`expo-notifications` can set a channel's sound to `null` from JavaScript but cannot set
`audioAttributes` at all, and `USAGE_ALARM` is what tells the phone's Do Not Disturb policy this
is an alarm rather than a notification. It is kept even with no tone to play.

### RepeatList and the Repeat row

How often an event happens (FR-5, #115). **The row sits after Ends and before Alerts**: it answers
"which days", the last thing to know about _when_ the event is, and every alert below it is laid
down once per occurrence it produces. Its choices open under it (#350). A segmented control was
the other candidate and fails on two counts: `MONTHLY` in tracked caps does not fit a fifth of a
390dp row beside the field's name, and a sixth state has to be able to appear.

**`AlertList`'s construction with one answer instead of a set** — the same 44dp rows, every one a
button, the same hairline group. The rows are **radios**, not checkboxes, and wear `ChoiceMark`'s
**ring** rather than its square, because pressing a second one takes the first away — the eye and
a screen reader should both know that before the press. A choice closes the list once made. `Never` is the list's zero and closed off with the rod, for the reason `None` is:
"happens once" is not a peer of "every week".

**Five choices** — Never, Daily, Weekly, Monthly and **Yearly** (#350; owner, 2026-09-28: a birthday
imported with `FREQ=YEARLY` read `Custom`, and none could be made on the phone).
**Each choice is said against the event's own day**: `Weekly on Thursday`, `Monthly on day 10`,
`Yearly on 25 December` — the date in the locale's own order. The
rule carries no day — the engine takes it from the start — so the row is the only place to check
which one before a whole term is filled with it. A number rather than an ordinal, because an
ordinal is a grammar per language (NFR-7).

**A rule the five cannot say is shown held, as a sixth row, `Custom`** — never read as `Never` and
never rounded to its nearest choice, because either would destroy it on the next Save. It arrives
from outside the app, nothing on the phone can build one, so pressing it is a no-op, and a caption
under the group says it is kept as it is unless another choice is pressed.

**Editing a series is titled as one.** The sheet's title becomes `Edit repeating event` where the
sheet opens. A new event has nothing yet to be ambiguous about and says nothing of the kind.

### ScopeList — which occurrences

Save or Delete pressed on one occurrence of a repeating event asks **which of them** before
anything is written (FR-5, #116): `This event` · `This and following` · `All events`. The caption
that used to say "saving or deleting changes every occurrence" went with it, since it stopped
being true.

**It asks on the editor's docked plane, not in a sheet of its own.** The question is about the edit
on screen, so the edit stays visible above it. A second sheet stacked on the first would cover the
very thing being asked about and add a scrim for no reason. The plane is titled with the question
(`SAVE CHANGES TO`, `DELETE`) and **takes the place of any open picker**, because a docked plane
holds one thing at a time.

**Every row is the action.** These are `RepeatList`'s 44dp rows in a hairline group, but they are
buttons, not radios. The press has already been made, so a radio followed by a confirm would ask
for the same decision twice. No row is loaded, because nothing is chosen until one is pressed. On a
delete the rows take `danger` ink and stay ruled, never a red plate (The Stated-Not-Amplified
Rule).

**Only answers that mean something different are offered.** On the first occurrence,
`This and following` is the same thing as `All events`, so it is left out. `This event` is left
out of a save that changed the Repeat row, because one occurrence cannot repeat on a rule of its
own. When one answer is left, the sheet saves at once rather than asking a question with one
answer — except a delete that would leave an event's tasks behind, which asks on one ruled row
whose words are the action (`Delete event`, through `names`; see Tasks). **A change to only the
colour or tags asks nothing** (owner, 2026-09-17): both belong to the
series (ADR-010), so every answer would change every week.

**The way out is `Keep editing`, not `Cancel`.** The footer's `Cancel` throws the whole edit away,
and the same word on the plane doing something gentler would give one screen two meanings. The
system Back button and Escape close the plane first, as they do for every plane.

**What each answer does** (`apps/mobile/src/occurrences.ts`):

- `This event` saves only what changed as an override on the series (ADR-008), so deleting the
  series takes the week with it. A colour or tags change made alongside goes to the series.
- `This and following` ends the series just before the occurrence and starts a new series from it.
- `All events` moves the whole series by what the occurrence was moved by, and its cancellations
  and overrides move with it.

### DefaultAlertsPicker

The FR-15 default, on the `WorkingHoursPicker`'s construction: the whole content is the control,
so no docked plane and nothing to strand, and `Done` commits nothing. **One kind of event at a
time** — twelve 44dp rows would put the second half of the sheet past an edge, which is the nested
scroller the plane exists to avoid — so the row that was pressed decides which list is shown, and
the sheet's title says so too. The default is a **set**, exactly the shape an event's alerts are,
which makes "no default" the empty set rather than a `None` row to be reasoned about.

### The Settings screen

**There is no `Alarm` row** (#97, the owner's call on 2026-09-13). The editor's Alarm switch is the
whole of the alarm, and it now means one plain thing: **on, the phone vibrates; off, an alert makes
only its sound.** The alert channel is built with vibration off, so the switch is the only thing
that adds it. The row that used to read `Vibration, no sound` with a quiet `Open` into the
channel's own screen went for two reasons. Once the switch's meaning is that simple, there is no
longer a fact the switch fails to state. And the row led into channel settings that Android hides
while notifications are denied, so it was the one part of the alarm a person could not reach. The
switch itself is still absent wherever an alarm cannot be delivered, which is everywhere but
Android; the owner removed it from iOS on 2026-09-10 rather than offer a switch that does nothing.

**What that costs, and how it is paid.** The `alarm` flag is a property of the event, and events
move between phones. So `canAlarm` on `EventEditor` **hides the control and never touches the
flag** — an event created on Android and then edited on an iPhone keeps its alarm, because
clearing it would let the quieter platform silently overwrite a decision taken on the louder one.
The alerts row's reading follows the same rule from the other side and stops naming the alarm
where there is none to set: the sheet never announces a property the reader can neither see nor
change. The flag is still stored, and still there the next time that event is opened on a phone
that has alarms.

Five groups divided by rule and not by heading, which is how this world separates one thing from
another: the calendar's shape (first day of week, working hours, week numbers), reminders,
appearance, and then two that are not settings at all but what the client currently _is_ — the two
zones and the data source, then the account. Those last two get a rule rather than a caption
explaining that they cannot be pressed. **A
caption belongs to the row above it**, so a row with one closes its group without a rule; that is
what orders the shape rows rather than taste. The working-hours and default-alert rows are
**readings that are their own control** — the editor's disclosure, in the cord, with no chevron
beside them. The list scrolls: seven rows cleared a 780dp phone before reminders were on it, and
ten do not clear one at the top of the OS font scale.

**The reminders group ends with a row saying whether an alert will arrive at all**, and that line
is the reason the group could ship. Two defaults a phone has refused permission for would be
controls quietly setting nothing. So the OS permission is a row like any other with the way out of
it beside it — an `Allow` button while the answer can still change, the plain sentence a browser
deserves when it cannot — and when the answer is yes, the caption becomes the one measurement on
the screen: how many alerts are actually waiting. The controls stay usable in every state, because
the event still records what was asked for even where nothing will deliver it.

**The account closes the screen, and it is a reading with a control beside it — not a
disclosure.** The working-hours and default-alert rows above it disclose a value they are already
showing, in the cord, with no chevron; `Signed out` is not a value anybody presses to edit by
hand, so the row states it and puts a quiet `Sign in` alongside, the shape the Notifications and
Alarm rows already use. It comes **last** for the reason the shape group comes first, read
backwards: nobody opens Settings twice to sign in.

**The Data source row is a live reading** (owner-approved states, 2026-09-13), and the one row in
the zones group that changes while the screen is open. It follows the Notifications row's shape: a
short reading on the row, and a caption under it only when the state has a consequence.
`This device only` (`This browser only` on the web) and `Synced with your account` stand alone.
`Waiting to sync` is **muted, not a failure**. Offline is an ordinary state for a calendar that
works offline, so the caption says changes are saved on this device and sync when the connection
returns. A signed-out phone still showing an account's calendar (#106) reads `This device`, and its
caption says whose calendar it is and that a different account's sign-in replaces it (#111). The
connection state is PowerSync's own status, not inferred from `connect` having been called: #98 was
exactly the case where those two disagreed.

Three readings, because there are three real states and one of them is easy to forget: signed out,
the account's own address with a quiet `Sign out`, and `Not in this build` — a build made with no
Supabase project configured, which is what a test harness and an unconfigured checkout both are.
The caption carries what the row cannot. Signed out, it says an account is what a second device
reads the same calendar from, so the reason to make one is a fact rather than a nudge. Signed in,
it says **signing out leaves this device's calendar exactly as it is** — which is why that control
is quiet and not `danger`: the word sounds like it takes something away, and here it does not.

**Density is still not on this screen.** It lives on the view plane under Month — one stored value
with one disclosure, beside the control that chooses the view it belongs to. Nor are FR-6's other
three clauses: quiet hours has no answer yet to what an alert inside the window does, arrival
alerts need a geocoder and a background-location permission, and a daily agenda push needs its
text worked out at the moment it fires, which a local notification cannot do.

### Tasks (#467)

Standalone tasks on the calendar surface (FR-14; shaped through Impeccable with the owner,
2026-10-03). No new world: the Tension world reading one more object, and the idea every choice
follows from is that **a task is a point in time, not a member.** It has no duration, so it never
takes space on the time grid and never takes a member's shape — no plate, no ground, no calendar
colour.

- **The mark is `ChoiceMark`'s square**: outlined in `textMuted` while open, a `field` plate with
  a drawn tick when done. It stands where an event's 3dp colour edge does, so a task is told from
  an event by shape rather than by colour (NFR-6). On the board it is the `small` square.
- **Done is said three ways**: the tick, the title struck through in muted ink, and `done` in what
  a screen reader hears. Never the mark alone.
- **The chip (`TaskChip`) is bare**: the small square and the title in caption, with no ground and
  no colour edge. An all-day event's chip is tinted with its hue and a task's is type on the band,
  so the two never read as one object. In the all-day band it is that chip's box, 24dp at
  `radius.sm`, and **a button that opens the task sheet; it never ticks in place**, because a
  target inside 24dp would have to guess between ticking and opening. A timed task sets its time
  in front in muted tabular caption (`15:00 Lab report`); a column under 96dp drops it, where a
  block drops its range, and the chip's name still says it. **In a month cell the chip is a line,
  not a target** (The Cell Is The Target Rule).
- **The row (`TaskRow`) is two targets side by side, never nested.** A 44dp checkbox at the
  leading edge, the square at its centre and `surfaceMuted` under a finger, ticks and opens
  nothing; the rest of the row opens the sheet, pressed as `EventRow` is. Hairline-divided, no
  fixed height. The Tasks tab and the agenda draw the same row, as search and the agenda share
  `EventRow`. On the tab a muted caption under the title says the due (`Sat 3 Oct · 15:00`); the
  agenda leaves it out under the day's head and puts a timed task's time at the row's end, in the
  column the events' times use.
- **The sheet (`TaskSheet`) is built from the editor's own rows**: `Title` in a boxed `TextField`;
  a `Due` switch that, turned on, opens the date wheel on the docked plane and grows a `Date`
  disclosure; a `Time` switch that opens the time wheel the same way and grows an `At` disclosure.
  Left off, the task is due on that date, all day. The switch asks "when?" and the wheel answers,
  so turning one on opens its wheel. **Save is held until there is a title** — a task with no words
  is nothing to tick off. Delete is the ruled `danger` button on a task that exists. Ticking is
  not the sheet's job.
- **An event's tasks belong to one occurrence and have no due of their own**: each is due when its
  occurrence starts. When the event is deleted they stay in Tasks, standalone.
- **On the board an event's tasks are drawn inside the event, not beside it** (owner, 2026-10-03):
  the band and the month cell carry only standalone tasks. A wide block lists them under its title
  as `TaskChip` lines, giving up its time range before a task (the grid already says when), and
  counts what does not fit on its last line (`+2 more`). A narrow block, a block with one line to
  spare, and an all-day chip draw `TaskCount` instead: the small square and how many are still
  open, the ticked square alone once all are done. **A block with only its title's line** (a
  30-minute event at a larger text size) ends that line in the mark, the title giving way
  (owner, 2026-10-04, #497): the square and the open count when wide, the square alone when
  narrow — hollow while any is open, ticked once all are done. Lines and marks, never targets — the event is
  the target, and its editor is where they are ticked. The event's name says them (`2 tasks,
1 done`). In the agenda they hang under the event's row as `TaskRow`s, one step in, with no
  time of their own.
- **The editor's `TASKS` group (`EventTaskList`) is `TagList`'s construction**, its own ruled group
  after Location and Notes and before Invitees, open rather than behind a disclosure: the boxed
  `TextField` (`New task`, placeholder `Add a task`) first, a task added on commit (return or
  blur), then a hairline surface group of rows. A row is two targets side by side, as `TaskRow` is: the whole left
  part is the 44dp checkbox (the square, the title never in caps and up to two lines, struck
  through in muted ink when done), and a separate 44dp remove target at the far end holds the
  drawn `close` at 16dp in `textMuted` (`Remove <title>`). On a repeating event a muted caption
  under the list says `For <day> only, not every time it repeats.`
- **On the sheet, an event's task shows no Due rows**: in their place a `Field` `Due` holds an inert
  44dp reading, `With Chemistry lab` in body ink — not the cord, since nothing there changes it —
  over a muted caption with the due (`Sun 4 Oct · 14:00`). On the tab its muted line names the
  event and leaves the date to the group head (`Chemistry lab · Tue 14:00`; all-day
  `Sports day · Tue`).
- **Deleting an event that has tasks asks first, even with one answer** (owner, 2026-10-03; an
  event without tasks still deletes at once). The docked plane says what happens to them —
  `Delete Chemistry lab. Its 2 tasks stay in Tasks.` — and the press is `ScopeList`'s ruled
  `danger` row reading `Delete event`, never a second red pill; a repeating event's sentence
  (`Its tasks stay in Tasks.`) heads its which-occurrences rows. The footer's `Delete` is held
  while the plane asks.
- **The Tasks tab stands in the Settings frame** (`app/(app)/tasks.tsx`), its title closed by the
  2dp rule, with **the `+` plate on the title row** (`SettingsPage`'s `action`): the board's 52dp
  `New`, named `New task`, the one loaded control on the screen, and the title yields to it at a
  large font scale. Groups run in the order a person asks: **Overdue**, **Today**, one per later
  date, **No date**, then **Done**, collapsed. Each head is the agenda's — a tracked-caps label
  with a tabular count at the far end, more air above than below — and Today carries the 3dp cord
  at its leading edge. `Done` is the one head that is a control: a 44dp row ending in the chevron,
  down while closed and up while open. Done tasks are always kept there, whatever the board shows.
- **Order on the board** (owner, 2026-10-03): a Month cell and the all-day band put **a day's events
  before its tasks**, because a booking is what a month is read for and three things due must not
  push a day's bookings behind `+N more`. A day's tasks run date-only first, then timed by time,
  and a Month cell puts open tasks before done ones, so a scarce line goes to what is still to do.
  **The agenda keeps tasks first**, as the brief has it: there a task is a row with room to be
  ticked. Year is unchanged: it marks whether a day is booked, and a task books no time.
- **`Done tasks: Show / Hide` is on the view panel**, a `Segmented` in a `Field` after the six
  views and under a hairline: it applies to the band, the month and the agenda, where density
  belongs to Month alone. Changing it closes the plane, as density does.
- **An overdue task stays on its day on the board**, never moved to today. The tab's Overdue group
  is where it gets attention.

**The `OVERDUE` head is set in `danger` ink** (owner, 2026-10-03). It is **the one stated
exception to red meaning a failed member** (The Stated-Not-Amplified Rule): an overdue task is a
commitment that has slipped, the nearest thing a list of tasks has to a failure. It is stated, not
amplified — the word carries it as well as the ink (NFR-6), the rows under it keep ordinary ink,
and nothing is filled. No other part of a task takes red: on the board an overdue task is only a
task on a past day.

### Overlays (#470)

D-3's schedule overlays, shaped through Impeccable with the owner (2026-10-04). Somebody else's
schedule laid over the person's own week — a school timetable, a rota, the holidays — and the
idea every choice follows from is that **an overlay is context, not commitment.** No new world:
the Tension world drawing a second structure standing beside the first.

**An overlay is a subscribed feed** (a calendar with `source = 'ics'`): read-only, its own colour
from the palette, shown or hidden with the calendar's own `visible`. Nothing new is stored.

**Its mark is the rod**: a 4dp bar in the overlay's colour, rounded at both ends, untinted. The
person's own events lead with a square 3dp edge or a tinted plate; an overlay leads with the
rod — on the board, in a month cell, in the agenda, in search, in the picker and on the board's
row. Mine and theirs differ in **shape** before they differ in colour, so the difference holds in
greyscale (NFR-6), and every place an overlay is named it is named **in words** too:
`Gimnazija: Maths`. The rod is The Borrowed Colour Rule's swatch drawn long — nothing is ever set
on it.

- **The board: a lane each, at the trailing edge of every day column**, in the same place all
  week so a track reads down the days as one thing. The person's own events lay out in what the
  lanes leave, so a school's seven lessons never narrow their meetings, and the cord between their
  appointments is still only their own free time. All the lanes together take at most 40% of a
  column; where that gives a lane 56dp or more (the day view, one or two overlays) each rod has its
  title beside it in caption ink, on the bench. Anywhere narrower a lane is 8dp — the rod and a
  hair either side — and the day view one press away is where a lesson is read. An overlay with no
  timed event that week takes no lane.
- **A rod is a button**, like a block. A touch on open grid within 8dp of a lane may have meant
  one of its rods; where it is also near one of the person's own events, the picker asks (The
  Ask, Don't Guess Rule), naming the overlay first. Pressed is a ground behind the rod, the column
  header's press: the rod is already its colour at full strength. A rod cut by midnight loses its
  rounding at the cut, as a block loses its edge.
- **All-day overlay events** (holidays) stay in the band, after the person's own: untinted, a
  hairline ring, the rod in front.
- **A month cell and an agenda day summarise each overlay once**, after the person's own: the
  event's title where it has one thing that day (`Christmas Day`), its name and count where it
  has several (`Gimnazija 7`). A school feed listed lesson by lesson would push every weekday's own
  bookings behind `+N more`. In a cell the count never yields to the name. An agenda row with
  several opens the day; with one, the event. The agenda head counts everything under it.
- **The year leaves overlays out**, because it reads how much of a day is spoken for. **Search
  finds them**, the muted line naming the overlay first (`Gimnazija · Room 12`).

**The board's row of overlays** sits under the control row, inside the header's rule, and is
**absent when there are none**. One chip each: the rod and the name in `label`. **Shown** is the
rod filled and the name in ink on `surface`; **hidden** is the rod as a ring and the name muted on
`surfaceMuted` — slack, a member carrying nothing. A reader hears a switch, `Show Gimnazija`, the
Settings switch's own words, because it is the same setting. It **wraps, never scrolls**: an
overlay scrolled out of sight is one nobody can find to turn back on. Targets are the floor tall,
the pill drawn smaller, and wrapped lines touch without overlapping. A feed whose last refresh
failed says `Didn’t refresh` on its chip.

**Not the person's busy time.** The editor's clash warning leaves overlays out; true free time
(D-4), the conflict radar (D-5) and shared free/busy are asked to do the same (#470, Dev B and
Dev C).

### The Schedule tab (#362)

A bar destination between the calendar and Settings (owner, 2026-09-28): a Schedule Job is the
product's second task, and Settings stays last. Since #467 the bar holds four,
**Calendar · Tasks · Schedule · Settings** (owner, 2026-10-03): daily use first — what is booked,
then what is due — and coordination after. The labels are in sentence case and fit together
(The Caps Names Things Rule, its one exception). Schedule stands in the Settings screen's frame — the
board header closed by the 2dp rule, no way back — and is **one scrolling form of five ruled
sections: When, Sessions, Rooms, Rules, People** (shaped through Impeccable, 2026-09-28; Rules
2026-09-30).

- **A section is named in `heading`, with what it holds beside it in muted body** (`People 200
people across 25 sessions`). What is wrong in it is said in words, `2 to fix`, in `danger`.
- **Sessions and rooms are `LinkList` rows** opening `SessionSheet` and `RoomSheet`. A row's
  conflict is a sentence in `danger` under its reading, spoken with the row, so the ink is never
  the only channel. Two sessions may share a name, so a row is keyed by the job's own key.
- **When's dates open their wheel under the row**, not on a docked plane: the plane exists because
  a sheet cannot grow, and a scrolling screen can. The zone is a plain reading — there is no zone
  picker to offer, so the job is the home zone's.
- **People are pasted per session**, one name per line, in a `TextField` of kind `names` (words
  capitalised, nothing corrected — a corrected name is a different person). The People section is
  the roster that reads as, once each with its session count, and it is last because it is the
  longest and the only derived one.
- **Check is pinned**, in a strip under the list closed by the 2dp rule, beside one sentence
  saying what the last check found. It was shaped at the foot of the form; at 200 students that
  put it behind 200 rows. A failure is that sentence in `danger`, and the rows say what and where;
  after a failed check the list is brought to the first one. Any edit clears the answer, because
  it described the job as it was.
- **`SessionSheet`'s window is one day and the hours on it**, set on the docked plane with the
  editor's own `Disclosure` and `PickerPlane`. Minutes and seats are a `TextField` of kind
  `number`, which takes digits only: anything else is dropped as it is typed, since a hardware
  keyboard, a paste or the web can type what the number pad cannot (owner, 2026-09-30).
- **Rules (`RuleList`, #363) list every rule, each turned on in place** (owner, through Impeccable
  `shape`, 2026-09-30). A job holds each rule once, except opening hours (#382), so the set is
  fixed and short, and listing it teaches what the solver can do. Two groups under tracked-caps
  heads, in the product's terms: **Must hold** (a switch each; its settings open under it, set a
  step in) and **Try to** (a priority each). A rule is a sentence in body, not a `Field` name: the
  sentence wraps and the control keeps its size.
- **A preference's weight is a priority, never a number**: Off · Low · Medium · High, read in the
  cord with the chevron (Off in muted ink), opened under the row as `RepeatList`'s rings with Off
  the zero under the rod. The whole row is the target. The lead says a higher priority wins.
- **Opening days are seven cells in the user's own week**: a day that is open is a loaded member
  (`field`, `onField` ink), a closed one the same end-capped shape outlined in `textMuted`, named
  in full to a reader. A cell stops growing at 64dp, so a wide screen does not draw 170dp bars.
- **A rule covers all of its kind until narrowed** (#382, owner, through Impeccable `shape`,
  2026-09-30). Once on, its settings gain a **Covers row**, a `Field` named for the one kind the
  solver reads for that rule (`ROOMS`, `PEOPLE`, `SESSIONS`), its `Disclosure` reading
  `All rooms` / `Everyone` / `All sessions`, a name, two names, or a count. It closes the rule's
  settings, so it draws no rule of its own under the rule's hairline. The gap has none and says
  `Covers everyone.`
- **The row opens `CoverSheet`**: one sheet for every kind, because a job's 200 people cannot open
  under a row. It is `TagList`'s construction: the kind in the title, the rule's sentence as the
  lead, **all of the kind as the list's zero** (a square, as `None` is on `TagList`) closed off by
  the rod, then a 44dp checkbox row per item with what tells it apart in muted ink (a room's kind,
  a session's length, a person's sessions). A filter field stands over lists longer than eight.
  Changes apply as made; `Done` closes. Ticking one item leaves all; ticking all clears the items.
- **Only opening hours repeat**, as sets, since two rooms keeping different hours is the likely
  first need. `+ Hours for other rooms` (quiet, leading `plus`) ends the rule; a set after the
  first starts under a hairline, over no rooms, and its Covers row ends in a danger X
  (`Remove these hours, Lab`). A room in two sets is said to be open only when both are, which is
  what the solver does with it. **A rule covering nothing is refused before sending**, on its row
  (`Choose at least one room, or all rooms.`), since the solver reads no list as everything.
- **The list says what it binds.** Opening hours say a session with no room isn't limited; room
  sharing says, on or off, what a room does with its seats; and what the solver keeps whether asked
  or not (no double-booking, a set time kept) closes the list as a sentence rather than as
  switches that would change nothing.

### The job's result (#364)

Once Check answers _Feasible_, **the strip's one action is Make the schedule** (primary). Check is
not drawn beside it, since the job has not changed and it would say the same again; any edit
brings Check back. The job is queued, and **its result is a screen of its own, pushed over the
form** (`app/(app)/schedule/job.tsx`; shaped through Impeccable with the owner, 2026-09-30). Back,
`Schedule job` with the chevron, returns to the draft untouched. It stands in the Settings frame,
titled `The schedule`, and reads top down in the order a coordinator asks: did it work, what did it
cost, when does everything happen.

- **While the solver has it: one sentence over the cord** (`JobProgress`): `Waiting for the
solver.`, then `Working · 22 s of about 40.`, with the 2dp accent line drawn across a hairline
  track as the time budget is used. It is time spent, not work done, so it steps with each reading
  and never sweeps; a smooth fill would claim a precision the solver never reported.
- **Did it work: one line**, `Runs 4 days · Wed, Sep 30 – Sat, Oct 3 · 6 sessions in 2 rooms`,
  in place of a score. The solver's `score` is not shown anywhere; only the ratios of penalties
  mean anything.
- **What did it cost: How it went.** One entry per Try-to rule the job turned on, in the job's
  order: the rule as the Rules list names it in `label`, its priority muted at the far end, and
  the outcome in body, in the coordinator's words (`Ben Horvat’s are furthest apart, 3 days 1 h
from first to last.`). A kept rule's outcome is muted. The section closes with **What would help
  most** under the 2dp rule, in tracked caps: the costliest rule, the person it binds hardest, and
  the change in the form's own terms. **No key, constraint name or number from the solver is shown**;
  names come from the draft, and `most_valuable_relaxation` is never drawn.
- **When: the timetable** (`SessionTimetable`), `List · Week` on a `Segmented`. List is the
  agenda's construction: a tracked-caps head per day with its count, a hairline row per session
  with the name, a muted `Hall A · 12 people`, and the whole range in tabular figures at the end,
  since an exam is read by when it ends too. Week is the board's grid at a fixed height, scrolling
  inside the list, one week at a time, with arrows only when the job runs into a second week. Its
  members carry the name alone (seven columns leave a phone ~45dp) and the carbon rod on top, since
  a session has no calendar colour. **Rows and members are not targets**; there is nothing to open.
- **Several solutions are switched by a `Segmented` of ranks and compared under it**
  (`RankComparison`, #434; owner, through Impeccable `shape`, 2026-10-01), drawn only when there
  is more than one. A cell carries its rank alone (`Schedule 2` to a reader). Under the switcher,
  one row per measure, hairlines between: **Runs** first, then each Try-to rule in the job's
  order, named as the Rules list names it with its priority muted at the far end, what the figures
  count in muted caption (`people over 1`, `most on one day`, `half within`, `first to last`),
  and **each rank's figure in tabular body directly under its own cell** — read across to compare
  a rule, down for a rank. The shown rank's figures are ink, the rest muted. **No figure is
  marked best**: which trade-off is worth it is the coordinator's call. A row every rank ties on is
  said once, centred (`15 days in all three`), so a tie reads as one; a rank never weighed reads
  `–`. Rows are not targets. The rank switched to is the one Publish offers (below).
- **Refused or failed: our sentence first, in `danger`, then the solver's own, muted**, as
  `The solver said: …`. Infeasible pins a quiet `Change the job` (Back to the form); failed, or a
  run with no time to weigh the Try-to rules, pins `Make it again`.

### Publishing (#365)

D-3's adoption mechanism: the schedule on the result screen becomes a feed people subscribe to in
the calendar app they already use (ADR-023; shaped through Impeccable with the owner, 2026-10-04).
No new world and no new mark: the result screen gains one footer action and one section.

- **Publish is the footer's one primary action** once a schedule is on screen:
  `Publish this schedule`, or `Publish schedule 2` when there are ranks, since **the rank shown is
  the rank published**. It is offered only here, because the names a feed shows live only in the
  draft just submitted; a job read back without it could publish keys. A run with no time to weigh
  the Try-to rules keeps `Make it again` instead.
- **`PublishSheet` asks one thing, the calendar's name**, what a subscriber's calendar list will
  call it (blank reads `Kairos schedule`, as the placeholder says), under one sentence saying what
  goes out: every session with its room, never people's names, to anyone with the link. The name
  is kept for the next publish.
- **Published is a section above How it went**, there only once something has been: a sentence
  (`Schedule 2 is published · version 3 · Sun, Oct 4, 21:14`), **the https link itself**, in ink,
  selectable and wrapping anywhere, then `Copy link` and `Share` (quiet; Share with the `export`
  mark, and absent in a browser with no share sheet). The link is shown rather than hidden behind
  its buttons, because it is the thing being handed out. Copy says `Link copied` while it is still
  the live link. No `webcal://` (owner): one link that Google's "From URL" takes and every chat app
  makes tappable.
- **Versions are listed once there are two**, newest first, under a tracked-caps head, in hairline
  rows like the timetable's: `Version 2 · Schedule 1` and the time in muted tabular figures, with
  `· withdrawn` once its link stopped working. Rows are not targets.
- **Republishing is the same footer, `Publish schedule 1 instead`**, shown when the rank on screen
  isn't the live one, and its sheet says what subscribers will see: their events move, and the link
  stays the same. While the rank on screen is the live one, the footer is empty.
- **Withdraw the feed is a danger outline at the section's foot**, confirmed on
  `WithdrawFeedSheet` (`DisconnectSheet`'s construction): the link stops working for everyone and
  publishing again makes a new one. Withdrawn, the section says so and keeps the versions, and the
  footer offers Publish again.
- **A new job is a new feed** (ADR-023), the one thing about versions this screen cannot show, so
  it is said twice: a caption above Withdraw, and the form's strip once the last job made has a
  live feed (`Feasible. Making it again starts a new feed and link.`).
- A refused publish or withdrawal is a failure `Notice` inside its sheet, which stays open with the
  name kept. A list that can't be read says `Couldn’t check whether this job is published.`, muted.

### The availability link (#468)

`/availability/<token>`, for somebody with no account who answers one link on a phone and leaves
(D-2; shaped through Impeccable with the owner, 2026-10-03). It sits **outside the tab shell and
its providers** (ADR-021): no tab bar, nothing started, the theme following the phone. It stands in
the Settings frame: the job's name as the title over the 2dp rule, then the dates in muted body,
one instruction (`Tap the times you're busy. Everything else counts as free.`) and, only when the
phone's zone isn't the job's, which zone the times are in.

- **Busy time is a rigid member** (`AvailabilityGrid`). A busy cell is a carbon plate
  (`borderStrong`), and busy cells running down a column **fuse into one member**, with end caps
  only where the run starts and ends. 09:00–11:00 reads as one rod, not four squares. The run is
  named `BUSY` in tracked caps at its start, so the state never rests on the fill, and every cell's
  name says busy, free or past in words. Free time is bare: what is left unmarked _is_ the free
  time. A slot that has begun is slack (`surfaceMuted`) and not a target.
- **A week of columns**, in the viewer's own week, paged with the pager's arms when the horizon runs
  past one. Rows are 30 minutes, 44dp at least, with the hour in the 60dp gutter (half hours
  muted) and a hairline on each hour. The grid is drawn in the viewer's zone, so a window can
  cross their midnight; the coordinator's window is read in the job's.
- **Three ways to mark.** A tap toggles a cell. **A day's header** marks all of that day busy, or
  clears it once it all is ("I can't do Tuesday"). With a mouse or pen, a drag paints the opposite
  of the first cell's state; touch never drags, because there the gesture scrolls, and the tap is
  the single-pointer alternative (WCAG 2.5.7). There is no "same every week".
- **The grid is one tab stop** (`role="grid"`): arrows move, Enter or Space toggles. Keyboard focus
  (`:focus-visible`, so a tap leaves none) is the cord as a ring drawn **outside** the cell, on
  the bench: over a carbon plate the cord would fall under 3:1.
- **Name and Send are pinned** in the strip under the 2dp rule, so the one action is never behind
  the grid. No name is said on the strip (`Add your name so they know who this is.`) with the marks
  kept; a failed send says so and keeps them. Sent is a sentence (`Sent. Thanks, Priya.`), what was
  sent (`Busy for 3 h on 2 days.` or `Free at every time shown.`) and a quiet `Change my answer`.
  The same browser opening the link again finds its answer and `Save changes`.
- **The link preview is generic** (`Kairos`, no job name) and the page is `noindex`, since it
  exists only behind its token.

## Do's and Don'ts

### Do:

- **Do** draw the accent as a line, a ring or a mark — the now rail, today's leading edge, the
  today collar, a caret, a focus state.
- **Do** reach for `field` when something is pressable and primary, and give it end caps, the
  wash, and the press spring.
- **Do** state rank with rule weight: hairline `border` to separate, 2dp `borderStrong` to close.
- **Do** set every time in tabular figures and in the one clock (`00:00`–`23:59`).
- **Do** grow the **target** rather than the drawing when something falls under the floor
  (`MIN_TARGET`: 44 on iOS and the web, 48 on Android), and ask the user when targets genuinely
  overlap.
- **Do** carry every state in at least two channels — the live segment has the field _and_
  `aria-selected`; today has the collar _and_ the word wherever it fits _and_ its accessible name.
- **Do** let rows size to their content, so Dynamic Type grows them instead of clipping them.
- **Do** read the palette through `useColour()`. The exported `colour` is the day bench and exists
  only for the handful of places that cannot read context (the Expo splash, `app.json` chrome).

### Don't:

- **Don't** fill anything with `accent` or set type in `field`. The two blues are told apart by
  shape, and breaking that is the one mistake this world cannot absorb.
- **Don't** put a tint behind today. The collar and the leading-edge cord carry it.
- **Don't** add a shadow, a glass surface, an elevation level or a second gradient. The loaded
  member's wash is the only one.
- **Don't** build the night bench on a blue-slate ramp. Carbon is not blue, and a second blue
  costs the first its meaning.
- **Don't** box a form field or put an all-round border on an event block.
- **Don't** dim a disabled control's fill — drop it to `surfaceMuted`.
- **Don't** fill an event block with its calendar's colour. The 3dp top edge is where that colour
  is stated.
- **Don't** carry a destination by a glyph, or reach for an icon font or a glyph character. Kairos
  draws its own marks (`Icon`, the chevron) in one 2dp stroke: direction, and what a control does
  to the thing it sits in (the password's eye). Apple's logo on its own sign-in button is the
  platform's, not ours (SignInSheet).
- **Don't** restore anything from _Station Time_ — not the departure-board yellow, not the station
  red, not `radius` 3/6/10, not the stepper, not a 12-hour reading.

### Knowing exceptions to the target floor

Two, both recorded rather than hidden, and both for the same reason — a chip is one caption line
in a container barely above the minimum, and a 44dp band on stacked chips would resolve silently
between them:

- A month-view chip is not a target; **its cell is**.
- An all-day chip is a **24dp** target in a band with no room for the picker that would otherwise
  ask. **A task chip in the band shares this exception** (#467): the same 24dp box for the same
  reason, and it only opens the task sheet, so the one small target never guesses between ticking
  and opening.
