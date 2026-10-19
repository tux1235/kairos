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
  outline: '#1D1B20'
  outline-ink: '#1D1B20'
  accent: '#F7409F'
  accent-pressed: '#D92F88'
  on-accent: '#1D1B20'
  accent-on-field: '#F7409F'
  field: '#1D1B20'
  field-pressed: '#000000'
  on-field: '#F7F7F3'
  on-field-muted: '#BDB9C4'
  scrim: '#1D1B20'
  danger: '#CF2C45'
  ink-blue: '#0078BF'
  ink-teal: '#00838A'
  ink-green: '#00A95C'
  ink-gold: '#BB8B41'
  ink-orange: '#FF6C2F'
  ink-red: '#E8384F'
  ink-pink: '#FF48B0'
  ink-plum: '#9E4FA5'
  ink-violet: '#765BA7'
  ink-graphite: '#88898A'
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
  note:
    fontFamily: 'Bricolage Grotesque (opsz 14)'
    fontSize: '13px'
    fontWeight: 600
    lineHeight: '18px'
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
    textColor: '{colors.outline-ink}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: '0 20px'
    height: '44px'
  button-quiet-pressed:
    backgroundColor: '{colors.surface-muted}'
    textColor: '{colors.outline-ink}'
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
  view-pill-live:
    backgroundColor: '{colors.field}'
    textColor: '{colors.on-field}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    padding: '0 9px'
    height: '30px'
  view-pill-quiet:
    backgroundColor: 'transparent'
    textColor: '{colors.outline-ink}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    padding: '0 9px'
    height: '30px'
  segmented-cell-live:
    backgroundColor: '{colors.field}'
    textColor: '{colors.on-field}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    height: '30px'
  segmented-cell-quiet:
    backgroundColor: 'transparent'
    textColor: '{colors.outline-ink}'
    typography: '{typography.label}'
    rounded: '{rounded.pill}'
    height: '30px'
  switch-on:
    backgroundColor: '{colors.field}'
    rounded: '{rounded.pill}'
    width: '52px'
    height: '30px'
  switch-off:
    backgroundColor: 'transparent'
    rounded: '{rounded.pill}'
    width: '52px'
    height: '30px'
  new-fab:
    backgroundColor: '{colors.field}'
    textColor: '{colors.on-field}'
    rounded: '{rounded.pill}'
    height: '52px'
  text-field:
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.md}'
    padding: '0 16px'
    height: '44px'
  link-row:
    textColor: '{colors.text}'
    typography: '{typography.heading}'
    height: '64px'
  task-row:
    textColor: '{colors.text}'
    typography: '{typography.heading}'
    height: '48px'
  wheel-row:
    textColor: '{colors.text}'
    typography: '{typography.body}'
    height: '44px'
  sheet:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.lg}'
---

# Kairos — Design System

`packages/ui/src/tokens.ts` is the build and this file is the intent. When the two disagree,
the tokens win and both are fixed in the same PR (CLAUDE.md §5). The frontmatter carries the
day palette (Overprint); the night palette (Black Stock) is in the table under Colors. The
direction was chosen on 2026-10-05 (ADR-024, #507) and shipped across #510–#515.

## 1. Overview

**Creative North Star: "The Riso Print"**

Kairos is a calendar printed on a risograph. Each calendar is a drum of ink. Events are screens
of that ink laid on the stock. Black (white at night) is the key plate that sets the type and
draws the rules. One fluorescent pink is the spot colour, and it only ever means _now_. By day
the inks multiply on off-white paper (**Overprint**). By night fluorescent inks screen onto
black stock (**Black Stock**). Where two events clash the inks overprint, the way two drums
would, and the darker or brighter mixed colour shows where they cross. A fine grain lies over
every window by day so the paper reads as paper; the black stock is solid.

Kairos is an **Operate** surface: the person comes to do a task. Being able to scan it, keep it
consistent and meet each platform's expectations comes before expression. The print world lives
in precise details: the ink blocks, the 2dp key rules, the die-cut pills, the pink numeral. It
never decorates. One component tree draws iOS, Android and the web (React Native 0.86 + Expo 57,
`react-native-web`). Nothing is styled per platform except the target floor.

Kairos is not a glass-and-gradient productivity app or a card dashboard. It does not use
coloured plates behind every row, and it is not a dark mode made by inverting the light one.
Black Stock is its own print run, with its own inks.

**Key Characteristics:**

- Inks overprint: `mixBlendMode` multiply on paper, screen on black (`blend[scheme]`).
- An event is a solid, calm block of its calendar's ink with a 3dp top edge. Its type is
  always key ink.
- The key plate draws every structural rule at 2dp, fills the selected pill, the primary button
  and the New button.
- One spot colour, pink, marks today and now and is never used for anything else.
- Lists are printed straight on the paper, divided by hairlines. There are no cards.
- Anything you press is a die-cut pill with a 1.5dp outline.
- One typeface, Bricolage Grotesque, in three optical cuts, heavy and tightly tracked.
- Grain on every window by day: the app shell and every sheet. The black stock is solid.

## 2. Colors

The palette is a print run: a paper stock, a key ink, one spot colour, and ten process inks for
calendars. Colour strategy: **restrained ground, committed inks**. The paper and key carry
almost everything. The inks belong to the person's calendars. Pink is the only colour the
interface itself owns.

### The two stocks

| Role                | Token           | Overprint (light) | Black Stock (dark) | Use                                                    |
| ------------------- | --------------- | ----------------- | ------------------ | ------------------------------------------------------ |
| Paper               | `background`    | `#F7F7F3`         | `#0A0A0B`          | The page under everything                              |
| Sheet / strip       | `surface`       | `#F7F7F3`         | `#151517`          | Sheets and the Notice strip; one step up only at night |
| Pressed / out-of    | `surfaceMuted`  | `#ECEBE6`         | `#1D1D20`          | Pressed rows and pills, out-of-month cells, out-of-day |
| Hairline            | `border`        | `#D9D7D2`         | `#2A2A2E`          | Row dividers, hour lines, cell edges                   |
| Key rule            | `borderStrong`  | `#1D1B20`         | `#EFECE7`          | 2dp structural rules, the pop-up's rod, busy plates    |
| Key ink (type)      | `text`          | `#1D1B20`         | `#EFECE7`          | All type and unchosen marks                            |
| Secondary type      | `textMuted`     | `#4F4C55`         | `#B9B4BD`          | Details, readings, the boxed field's border            |
| Faint type          | `textFaint`     | `#6E6A74`         | `#8F8A95`          | Hour labels, weekday heads, disabled words             |
| Reversed type       | `textInverse`   | `#F7F7F3`         | `#0A0A0B`          | Type on a key-ink plate                                |
| Pill outline        | `outline`       | `#1D1B20`         | `#726D78`          | The 1.5dp edge of quiet pills, switches                |
| Pill word           | `outlineInk`    | `#1D1B20`         | `#B9B4BD`          | The word inside a quiet pill                           |
| Spot colour         | `accent`        | `#F7409F`         | `#FF5CC2`          | Today, now, the poster numeral, the active tab         |
| Spot, pressed       | `accentPressed` | `#D92F88`         | `#E04BAA`          | Pressed state of a pink thing                          |
| On spot             | `onAccent`      | `#1D1B20`         | `#0A0A0B`          | Small type on pink is key ink, never white             |
| Spot on the plate   | `accentOnField` | `#F7409F`         | `#E0189A`          | The New button's plus                                  |
| Plate               | `field`         | `#1D1B20`         | `#EFECE7`          | Primary button, selected pill, switch on, New button   |
| Plate, pressed      | `fieldPressed`  | `#000000`         | `#D5D1CB`          | Pressed plate                                          |
| On plate            | `onField`       | `#F7F7F3`         | `#0A0A0B`          | The word on a plate                                    |
| On plate, secondary | `onFieldMuted`  | `#BDB9C4`         | `#5A5560`          | The New button's hint                                  |
| Scrim               | `scrim`         | `#1D1B20`         | `#000000`          | Behind a sheet, at `SCRIM_OPACITY` 0.5                 |
| Danger              | `danger`        | `#CF2C45`         | `#FF8090`          | Failure, overdue, destructive actions, the clash badge |

Black Stock is a second print run, not an inversion. The stock is a solid near-black (owner,
2026-10-07, #529: the first pull's `#151418` under a screened grain read as chalk). The sheet
steps up to `#151517` so it lifts off the black. Quiet pill outlines drop to a mid grey (`#726D78`) so a row of six view pills
doesn't glare. The spot colour on the plate darkens to `#E0189A` so it holds up on the white
New button.

### The inks

Every calendar stores one of ten hexes (`calendarColours`, unchanged since P1 so stored data
never migrates). `inkFor(hex, scheme)` prints the stored hex as its riso ink for the stock it is
on. A hex from off the palette (an imported Google colour) prints as itself.

| Stored name | Stored hex | Overprint ink | Black Stock ink |
| ----------- | ---------- | ------------- | --------------- |
| Blue        | `#3B82F6`  | `#0078BF`     | `#4DA6FF`       |
| Teal        | `#0D9488`  | `#00838A`     | `#24BDB1`       |
| Green       | `#15803D`  | `#00A95C`     | `#33DB8C`       |
| Gold        | `#B7791F`  | `#BB8B41`     | `#F2B84B`       |
| Orange      | `#EA580C`  | `#FF6C2F`     | `#FF8B3D`       |
| Red         | `#DC2626`  | `#E8384F`     | `#FF6B7E`       |
| Pink        | `#DB2777`  | `#FF48B0`     | `#FF5CC2`       |
| Plum        | `#C026D3`  | `#9E4FA5`     | `#E07EEB`       |
| Violet      | `#8B5CF6`  | `#765BA7`     | `#A98BF5`       |
| Graphite    | `#71717A`  | `#88898A`     | `#A7A3AD`       |

The day inks are the riso drum colours (Blue, Teal, Green, Gold, Orange, Bright Red, Fluorescent
Pink, Plum, Violet, Grey). The night inks are the same drums pushed bright enough to screen onto
black.

### Named rules

**The Ink, Not Paint Rule.** Calendar colour is never laid on as an opaque fill. Every mark made
in a calendar's ink (event screen, month dot, ink bar, overlay rod, all-day chip, now line)
blends with `blend[scheme]`: multiply on paper, screen on black. Two events that overlap
overprint, and you can read the crossing. A new surface that draws calendar colour inherits the
blend, or it is not part of this world.

**The Key Ink Type Rule.** Type on an ink is always key ink (`text`), never white and never the
ink itself. The token test asserts key ink against every ink's screen on both stocks at NFR-6
contrast. The ink says which calendar. The key says what.

**The Spot Colour Rule.** Pink means _today_ and _now_. It is the today numeral on the poster
header, today's ring in the month and the year, today's head in the agenda and the week columns,
the now line and its pill, the active tab's disc, and the figure beside the masthead name (the
year or a count, in the comp). It is not a brand colour, a link colour or a highlight. Pink set
as type appears only at 19dp or larger and bold. Anything small set on pink uses `onAccent`
(key ink).

**The Key Plate Rule.** The key ink is the only fill the interface uses for itself. It fills the
primary button, the selected view pill and segmented cell, the switch when on, the chosen
ChoiceMark and the New button. Everything else is outlined or printed straight on the paper. A
second filled colour for chrome breaks the run.

**The Stated, Not Amplified Rule.** Danger is said in words in `danger` ink: a failed sync, an
overdue task, a destructive button outline. The one filled danger mark is the clash badge on an
agenda row (red on paper, pink on black stock, per the comp). It always stands beside the words
"overlaps X" so the colour is never the only signal.

**The Contrast Nudges.** The comps were tuned to pass NFR-6 (WCAG AA, 4.5:1 for text) and the
nudges are part of the system: `textFaint` `#7D7983` → `#6E6A74`; pink as text `#FF48B0` →
`#F7409F` (the ink `#FF48B0` stays for screens); the now pill's word white → key ink on pink;
red as text `#E8384F` → `danger` `#CF2C45`. Don't revert a nudge to match a comp.

**The Faint, Not Faded Rule.** A quieter state (a day gone by, an event that has ended, a day
outside the month) is said in a quieter ink or a lighter cut, never by an opacity over its
type. The fades took a past weekday to 2:1 on black stock and 1.8:1 on paper, and the token
test can't see an opacity (#732). An opacity may still dim an ink (a screen, a dot, an edge),
which carries no words. `faded-contrast.test.tsx` measures each word through every opacity
above it.

## 3. Typography

**One face, three cuts.** Bricolage Grotesque is bundled as static instances, because a variable
font's optical-size axis doesn't survive React Native on all three targets. `fontFamilyFor(weight,
size)` picks the cut and resets `fontWeight` to `normal`, so no platform fakes a bold:

- **Display** (opsz 96, weight 800) at 48dp and up: the masthead name and the poster numeral.
- **Title** (opsz 30, weight 700/800) at 20dp and up when the weight is 700 or more: sheet titles,
  agenda day heads, week column dates.
- **Text** (opsz 14, weights 400–800) for everything else.

The ramp is heavy and tightly tracked, the way a poster sets type. Body type is weight 600, not
400, so it holds up next to the inks and through the grain.

| Variant   | Size / line | Weight | Tracking | Use                                                      |
| --------- | ----------- | ------ | -------- | -------------------------------------------------------- |
| `display` | 56 / 58     | 800    | −3       | Masthead name (scales to 0.55, then wraps between words) |
| `title`   | 22 / 26     | 800    | −0.6     | Sheet titles, agenda day heads, the masthead figure (20) |
| `heading` | 16.5 / 20   | 700    | −0.2     | Row labels in LinkList, task titles                      |
| `body`    | 15 / 20     | 600    | 0        | Values, button words (at 800), readings                  |
| `label`   | 13 / 16     | 700    | 0.1      | Pills, segmented cells, Field labels, month dates        |
| `note`    | 13 / 18     | 600    | 0.1      | A sentence of explanation: settings, rules, sheets       |
| `caption` | 11 / 14     | 600    | 0.2      | Details, counts, year dates: the board's metadata        |

Sizes set off the ramp are each tied to one geometry, and each is named in its component's
section: the poster numeral (84 / 72, ls −5), the editor title (34 / 40, ls −1.4), the editor's
time figures (40 / 44, ls −2), event block titles (10.5 / 12), hour labels (10 / 12), weekday
heads (10 / 12, ls 0.6), the agenda row title (15.5 / 19). They are not general tokens. A new
surface uses the ramp.

**The Tabular Rule.** Every figure a reader compares against another (times, dates, counts,
durations, hour labels) sets in tabular figures through `Text numeric` (`fontVariantNumeric` on
the web, `fontVariant` natively). A column of times that shifts as the digits change can't be
scanned.

**A sentence is a note, a reading is a caption (#629).** Explanation a person reads as a
sentence (under a setting, a rule, in a sheet) is `note` at 13, the iPhone's footnote size: at
the 11 of `caption` it read too small on Settings and Schedule at 100% Text Size. `caption` stays
for the board's metadata (an event's details, counts, the year's dates), where density is the
point (FR-4). The Schedule tab's step labels are `label` at 13, capped at 1.1× so the five still
fit a 390dp phone.

**The Sentence Case Rule.** Words that act (button words, sheet titles, tab labels, pill labels)
are sentence case. Caps (`caps`: uppercase plus `CAPS_LETTER_SPACING` 0.8) are kept for words
that name a value: Field labels, the editor's tile keys, weekday heads. Caps never sit above a
heading as an eyebrow.

**Type honours the OS font scale.** Every variant scales with the system setting (the #421
multiplier on the web). Rows grow to hold their words. A geometry that can't grow (a 30dp pill,
a month cell) clips to one line by intent, and its accessible name carries the full words.

The board's furniture stops growing at a set scale (`Text` `maxScale`, #533): day names, dates
and hour readings at 1.4×, the now pill at 1.2×, the year's dates at 1.15× (two figures are 16dp
there, inside the ring's 17; at 1.2× with a point of margin each side they were cut on the
iPhone, #585, so the has-events rule is now exactly as wide as the figures). Past that a two-digit
date no longer fits a seventh of a phone and was cut to `1…`. The box grows with the same capped
scale: the month's disc is its 22dp line at that scale plus 8 (30 at 1×, 39 at 1.4×), and the
week row is the disc plus 24. Events and tasks are content and follow Text Size in full; a timed
task's grid mark is the chip's 14dp line at the full scale plus 4, never under 18. The editor's
Starts and Ends figures stop at 1.4× too, and past what their half of the row holds (a 375dp
phone at 1.4×, a 12-hour `11:45 PM`) they are set smaller until whole, on one line (#815). Their
`STARTS` and `ENDS` keys follow Text Size in full.

On Android a cap holds the line and the tracking too (#646). React Native caps the font size
alone there: the line and the tracking went on growing with the full Text Size, and the capped
size was rounded up a pixel past the cap, so the year's `11` read `1..` at 125% and the now pill
`16:3.` at 200%. Past its cap a capped Text on Android is set at the capped values outright
(`cappedOnAndroid`), its size a hair under a whole pixel so the round up lands on it. The tab
labels are capped the same way (`Schedule`, whole at 200%).

**On Android, Text Size is a straight line, as on iOS (#831).** Android 14 and later grow type
along a curve, the larger a size the less, and React Native sends a size and its line through
that curve apart. Our lines are set tight (the title 22 on 24, the display 56 on 58), so at One
UI's largest Text Size a line came out shorter than its letters and Android cut them through:
event titles word by word, the weekday, the meta, the tab labels. So every Text on Android is set
by hand at the system's scale, size, line and tracking alike, with Android's own scaling off
(`androidScale`, then `cappedOnAndroid`), capped Text at its cap. Large type is therefore larger
on Android than the platform's curve would make it, and the same as on the iPhone, where these
screens passed at 200%. The setting is still followed in full; only the curve is not. Text
fields keep Android's own scaling: they were whole at the largest size.

## 4. Layout

**Spacing** is a 4dp ladder: `xs` 4, `sm` 8, `md` 16, `lg` 24, `xl` 32. Page gutters are 16dp.
List rows pad 8dp vertically inside their target. The comps' tighter optical values (5dp between
pills, 9dp pill padding, 10dp month gutters, 14dp around the New button) are kept where they set
a print geometry. They aren't general spacing.

**The page.** Every tab is the same page: a masthead (display name, actions above or beside it)
or, on the day/week board, the poster header. Under it comes the view pills row, then the
content printed straight on the paper, then the tab bar closed by a 2dp key rule on top. The New
button floats bottom right over the content on the calendar tab.

**The board.** The time grid has 43dp per hour (`HOUR_HEIGHT`, read off the comp: 08:30–20:30
fits on a 390×844 screen) and a 38dp gutter of two-digit hour labels. The month is seven equal
columns. A compact month prints only the weeks that hold its days. The year is two months
across.

**The Target Is Not The Drawing.** The drawing follows the comp, and the target follows the
platform. `MIN_TARGET` is 44dp on iOS and the web and 48dp on Android: the floor is each
platform's own. A small drawing (a 30dp pill, a 20dp ChoiceMark, a 14dp swatch) sits inside a
target that meets the floor, through padding, `hitSlop` or a parent row that is the target. A
quarter hour on the grid is about 11dp, so the grid derives `MIN_TOUCH_MINUTES` from
`MIN_TARGET`: a tap is read against a band the height of a target, never the drawn block alone.

**The Cell Is The Target Rule.** In the month and the year, the day cell or the month is the
target. The chips, dots and numbers inside it aren't separate targets, and nothing inside a cell
competes with it.

**The Ask, Don't Guess Rule.** When a tap lands where more than one thing could be meant (two
overprinting events, an event and the empty slot behind it), `hitColumn` returns every candidate
and `EventPicker` asks. The grid never picks the top one silently.

**The One Clock Rule.** Every time on every surface is formatted through `clock.ts`, on the
24-hour clock (00:00–23:59). No component formats a time by itself.

## 5. Elevation & Depth

The world is flat, as a print is. Depth comes from overprint and rules, not shadow. Three things
are the exception.

**The sheet.** A sheet rises from the bottom over a `scrim` at 0.5. Its edge against the page is
the docked plane: a 2dp `borderStrong` rod across the top of the plane it docks to, with the
sheet's top corners trimmed at `lg` 18. There is no grabber and no top rule drawn on the sheet
itself. It rises by 24dp and fades in over 200ms ease-out cubic. Reduce Motion drops the
translate.

**The pop-up** (#657). A picker or a question set inside a sheet — a date or time wheel, the
Repeat, Alerts, Calendar, Colour or Tags list, the This event / All events question — is a card
in the middle of the screen, over the sheet blurred (`expo-blur`, intensity 40, the scheme's
tint) and tinted with `scrim` at 0.2. Where there is no blur, the tint is the full 0.5. The card
is the paper itself, opaque and grained: corners at `lg` 18, a 2dp `borderStrong` rod across the
top, at most 360dp wide and 16dp in from the edges, clear of the safe area and the keyboard. It
has no shadow; the blur is the depth. It fades in and grows from 0.96 over 200ms ease-out cubic,
and Reduce Motion drops the growing.

**The New button's shadow.** The New button is the one object that floats over the content, and
the comp gives it a soft ambient drop: `shadowColor #141218`, opacity 0.25, radius 9, offset 0/6,
Android elevation 6. It is the only shadow in the system. It is soft, never a hard offset block.

**Grain on every window, by day.** `Grain` lays a tiled noise image over the app shell and again
inside every sheet. It is tinted `#807A73` at 0.035, multiplied into the paper, hidden from
assistive tech and inert to touch. The black stock carries none (#529): grain screened onto
black can only lighten it. A new window that
leaves out the grain looks like a different material.

**Motion.** Presses spring: anything you press scales to `PRESS_SCALE` 0.96 on `pressSpring`
(stiffness 420, damping 18, mass 0.7). Durations are `press` 90, `fast` 150 (switch knob) and
`base` 200 (sheet rise). Reduce Motion stops the spring and the slides. Nothing animates for
decoration.

## 6. Shapes

Three cuts, each with one meaning:

- **The die-cut pill** (`pill` 999) is anything you press: buttons, view pills, segmented cells,
  the switch, the New button, the now pill, today's ring.
- **The rubber stamp** (`sm` 3) is a value that labels a thing: tags as stamps in the editor
  (1.6dp key outline, 12.5/800), and the tile reader's press.
- **The trimmed corner** (`md` 8 for a text field, the clash badge and the now pill; `lg` 18 for a
  sheet's top) is a container's edge.

Everything else is square: the event screens, the month cells, the ChoiceMark's many-choice
square, the plates in the availability grid. Rules are 2dp (key) or a hairline (`border`).
Outlines on pills are 1.5dp.

**The Key Rule.** A 2dp `borderStrong` rule closes every structural band: the week board's
all-day band, the month's weekday row, the tab bar's top, the editor's time block (above and
below), the docked plane, the zero row in a choice list, the Notice strip. Hairlines divide items
inside a band. A third weight of rule is a defect.

## 7. Components

Every component lives in `packages/ui` and is drawn once for three targets. Each section below
says what the component looks like now and the behaviour that look depends on.

### Primitives

**Button** (`components/Button.tsx`). A die-cut pill: 1.5dp border, `pill` radius,
`minHeight MIN_TARGET`, 20dp side padding, the word in `body` at weight 800, sentence case.

- `primary`: a `field` plate with the word in `onField`, `fieldPressed` when pressed. One per
  surface: the thing the surface is for.
- `quiet`: transparent, a 1.5dp `outline` edge, the word in `outlineInk`. With an icon and no
  word it's a bare mark.
- `danger`: a `danger` outline with a `danger` word. Destructive actions are outlined, never
  filled.
- `plain`: the word alone in `textMuted`, for a quiet way out (Search's Close, a page's Back) or a
  head's own action (`Clear`, `Edit`). The editor's Cancel is `quiet`, not `plain`: as a grey
  word it was hard to see as a button (#588).
- Disabled: transparent ground, `border` hairline edge, `textFaint` word. A disabled button
  recedes and still reads as a button.
- Non-primary pressed: `surfaceMuted`. Every press springs to 0.96.
- `large` is 48dp with a 24dp mark at stroke 2.4. `trailing: 'down'` adds the 20dp chevron.

**Text** (`components/Text.tsx`). The six variants, the tones `default`, `muted`, `faint`,
`inverse`, `accent`, `onField`, `onFieldMuted` and `danger`, `caps`, and `numeric`. It is the
only component that sets type. It picks the cut through `fontFamilyFor`.

**Icon** (`components/Icon.tsx`). Stroked line icons drawn as SVG, 20dp at stroke 2 by default.
No glyph or emoji icons.

**Switch** (`components/Switch.tsx`). A 52×30 pill track with a 1.5dp border and a 24dp knob.
On: a `field` track with an `onField` knob. Off: transparent with an `outline` edge and a `text`
knob. Pressed: `fieldPressed` or `surfaceMuted`. The knob slides over 150ms. `hitSlop` brings
the target up to `MIN_TARGET`. Role `switch`, `aria-checked`.

**Segmented** (`components/Segmented.tsx`). The view pills' die-cut pill as an equal-width
group: 30dp cells, a 1.5dp edge, 5dp apart, `label` type. The live cell is the `field` plate.
The group's own height meets the floor, so each 30dp drawing sits in a full target.
`aria-selected` marks the live cell.

**TextField** (`components/TextField.tsx`). Four appearances.

- `boxed` (the default): a 1.5dp `textMuted` edge, `md` radius, 16dp side padding, `minHeight
MIN_TARGET`, `body` type. Focus turns the edge to `text` at 2dp.
- `flat`: no box. A 2dp `text` rule appears underneath only on focus. 15/700. Android draws no
  rule of its own: the app theme's `editTextBackground` is transparent (#601), so its fields start
  from no padding, as iOS's do.
- `title`: the event editor's title, 34/40 at 800, tracking −1.4. The placeholder is set
  untracked: Android clipped a tracked one to its first letter (`U`, #588).
- `note`: 13/16 at 600 in `textMuted`.

The caret and selection are pink, the one place the spot colour marks something other than
today: it marks where you are now in the text. The placeholder is `textMuted`. The browser focus
ring is suppressed on the web because the edge carries focus. Multiline starts at 88dp. A
`trailing` slot keeps `MIN_TARGET` on the right for a reveal or clear button.

**Field** (`components/Field.tsx`). A labelled value: the label in `label` caps, `textMuted`,
the value row under it, an optional `below` line, and a hairline underneath unless `last`.

**ChoiceMark** (`components/ChoiceMark.tsx`). The tick for a choice list.

- `one` (a ring): a 20dp ring with a 2dp `text` edge and a 10dp `field` dot when chosen.
- `many` (a square cut): 20dp. Chosen is a `field` square with an `onField` check. Unchosen is a
  `text` edge, or a `danger` edge when `alarm` (an overdue task).
- Sizes: small 10dp at stroke 1.6 (solid when done, no tick), medium 18 at 2, large 22 at 2.2.

**Wheel** (`components/Wheel.tsx`). Five rows of `MIN_TARGET` each. The live row sits between
two 1dp `text` rules. The top and bottom fade into the sheet through `wash` masks, which are the
only gradients in the system. `DateTimeWheels` puts the date, hour and minute wheels together.
A flick coasts as far as `decelerationRate="normal"` carries it and runs out on its own. iOS bends
the coast to end on a row. Android and the web let it come to rest, then glide the nearest row
into the band (at most half a row, the platform's own short scroll), as Android's own pickers do.
Android's native snap is off: it stopped the coast dead on the row it predicted (#829).

**Notice** (`components/Notice.tsx`). A strip on `surface` closed by a 2dp `borderStrong` rod on
top. A `body` message (`danger` tone for a failure) and an optional quiet Button. A failure is
`role="alert"` and assertive, a quiet notice polite. The caller owns how long it shows, so it is
not a prop. When the action would leave the sentence less than 5/8 of the strip (a 200% Text
Size), the action goes under the sentence at the trailing edge (#650). On a phone an address in
the sentence breaks only before it, never at its dots (`gmail.` / `com.`); its full stop is the
sentence's own.

**Grain** (`components/Grain.tsx`). See Elevation & Depth.

### Sheets

**Sheet** (`components/Sheet.tsx`). The docked plane: rises from the bottom over the scrim, with
its top corners trimmed at `lg` 18 and a 2dp `borderStrong` rod across the top of the plane. No
grabber. The title is sentence case in `title`, or a `header` replaces it (the editor's
Cancel / Save bar). It takes 85% of the screen at most, or 94% when `tall`. The footer sits on a
1dp `border` hairline with its buttons right-aligned. When they don't fit one line (a 200% Text
Size), a destructive action keeps the leading end of the first line and Cancel and the primary
go together under it, at the trailing end (#647). The sheet carries its own grain. It rides
the keyboard so the focused field and the title stay on screen.

A choice inside a sheet is a **pop-up** (#657, see Elevation & Depth), never a second sheet
stacked on the first. Its head is the PickerPlane row: what it sets in `label` caps `textMuted`,
and a quiet Done (Keep editing for the save question, Cancel for New task). Done, a tap outside and Back all close it.
Notes is one (#697): its field keeps what is typed, so closing it keeps the note.
A wheel keeps what it was turned to; a single-choice list closes on the row pressed; the save
question closes with nothing saved. While it is open, the sheet behind is hidden from a screen
reader and the card is a modal dialog; at 200% Text Size it scrolls inside itself. Invitees, Find
a time and Propose stay in place under their rows: a small form and two sets of slots, not one
value.

**SignInSheet**, **PasswordSheet**, **ICloudSheet**, **SubscribeSheet**, **CodeField**. Boxed
TextFields under Field labels and one primary button. Errors are said in `danger` words under the
field. Password fields reserve the trailing slot for show/hide.

**CalendarEditSheet**, **NewCalendarSheet**, **DeleteCalendarSheet**, **ClearCalendarSheet**,
**ClearDoneSheet**, **DisconnectSheet**, **TransferSheet**. A name field, the ColourPalette, and the destructive
action as a `danger` outline at the foot with a sentence that says what it will do.

**ColourPalette** (`calendar/ColourPalette.tsx`). Ten swatches, five across, each a 20%-wide
target `MIN_TARGET` tall. The disc is filled with the ink the colour prints in on the stock
being shown (`inkFor`), so the colour picked is the colour the event is printed in; the stored hex
is what is saved. The chosen one wears a 36dp collar with a 2dp `text` ring. A swatch is the one
place a calendar colour fills a shape opaquely, because nothing is set on it.

### The board

**PosterHeader** (`calendar/PosterHeader.tsx`). Today's date as an 84dp numeral (weight 800,
tracking −5) in pink. Its line box is the face's own 101 (1.2em), pulled in by −16 above and −18
below: a native line shorter than the face cuts the figures' tops (#529). On the right it carries
5dp of padding taken back by a −5 margin: the tracking ends the print inside the last figure's
ink, and iOS cut that edge (#585). It keeps its size at
every Text Size; the weekday and meta beside it scale. A second impression in `inks.blue` sits 2.5dp right and 2dp
down, blended, at 0.9 opacity on paper and 0.95 on black stock: the misregistered second drum.
The weekday is in `title`, the meta in `label` `textMuted`: the month and the ISO week
(`October · week 41`). The meta breaks only after a `·`, onto a second line at most, so a large
Text Size takes the time zone whole onto its own line rather than cutting it (#647). Outside this year the month is written with its year in the locale's own
form (`October 2025 · week 41`), and so is the numeral's spoken name, so a board paged into
another year never looks like this one (#587). This year is left unsaid. The numeral is adjustable (swiping
increments or decrements the board) and pressing it goes to today. Search, layers, the radar and
the pager's two arrows sit on a row of their own above the numeral, at its trailing end, as on the
month (owner, 2026-10-10, #589): on every pointer, a phone's finger as well as a mouse (#563). The
board still swipes, and a keyboard pages with the arrow keys. The way up a level sits at the
row's leading end (see the board's way up below). When the weekday doesn't fit beside the numeral
(a 320dp phone on a Wednesday), it is set short (`Wed`), and smaller still, never below 20dp,
where the face changes cut (#471).

**The way up** (#589). A `plain` button with the `previous` chevron, named for the level above:
`Week` on Day and 3 days, `Month` on Week, `Year` on Month and Agenda (its accessible name is
`Back to Week`, as a page's Back is). It keeps the date in view. It takes the room the controls
leave, and where its word doesn't fit there (a 200% Text Size) it keeps the chevron alone, as a
platform's Back drops a title it has no room for: the word pushed the pager's Next arrow off the
screen (#647). Its accessible name is the same either way. Android's Back climbs the same
ladder while the calendar is the tab in front. The year has none.

**Masthead** (`calendar/Masthead.tsx`). Every other page's head: the page's name at display size
(line 54, scaling down to 0.55 to fit). A name still too long at 0.55 wraps between its words at
that size on the display token's leading (line 32), never cut: a job's name on the availability
page (#468). Set smaller, it keeps the display cut it was measured in: below 48dp the type scale would pick the title cut, about 10% wider, and `Schedule job` beside Published came out cut (#629). It never breaks inside a word: a word too wide for the room even at 0.55 (`September`
at a 200% Text Size) is set smaller until it is whole (#586). The name is measured off-screen,
where nothing constrains it, since in its room it can never measure wider than the room. Beside it, an optional figure in `title` at 20dp in pink:
the year on the month and agenda, the count of open tasks on Tasks. It stands at least 10dp clear of the
name's last letter: the name's room keeps the 3dp its −3 tracking leaves past its print, so the
`s` of `Tasks` is neither cut (#673) nor touching the figure (#700). It sits on the name's
baseline (a wrapped name's first line), set by baseline alignment rather than a lift from the
bottom: the name's line is shorter than its face, which each platform takes up differently, so
a fixed 6dp lift set the figure 2.7dp low on the iPhone (#700). The figure is a reading (a
number about the page), never a category label. Pressing the name goes to today. `actionsAbove`
puts the page's controls on their own row above the name when they don't fit beside it (the
month, owner decision 2026-10-06, for a 390dp phone). Where the name at full size, its figure and
the controls fit the width, they sit beside the name, level with its top (#563). `up` puts the
way up at the leading end of the row above the name, which it then takes even when the controls
sit beside the name.

**ViewPills** (`calendar/ViewPills.tsx`). Day, 3 days, Week, Month, Agenda, Year as a horizontal
tablist of die-cut pills: 30dp, 1.5dp edge, 7dp side padding, 5dp apart, each inside a
`MIN_TARGET` target. 7 rather than the comp's 9 so all six fit a 390dp phone at the default Text
Size (382dp; owner, 2026-10-10, #585). The words follow Text Size until the six fill the row, then stop growing, and on a narrower phone they give way down to 0.85× (11dp), so all six stay in view without a sideways scroll (#626); only past that does the row scroll. Their accessible names are whole either way. Live is the `field` plate with an `onField` word (`fieldPressed` pressed).
The rest are transparent with an `outline` edge and an `outlineInk` word (`surfaceMuted` pressed).
`aria-selected`.

**NewFab** (`calendar/NewFab.tsx`). A 52dp `field` pill, 14dp from the right and 12dp from the
bottom. A `plus` in `accentOnField` (20dp, stroke 2.4), "New" at 14.5/700 in `onField`, and nothing after
it: the comp's example sentence was dropped (owner, 2026-10-06). It carries the system's only shadow.

**TimeGridView** (`calendar/TimeGridView.tsx`). Day, 3 days and Week.

- 43dp per hour, a 38dp gutter. Hour labels are two digits (`09`) at 10/12/700 in `textFaint`,
  hidden where they would collide with the now pill.
- Hours are `border` hairlines. On 3 days and Week a 1dp `border` rule runs down each day's
  leading edge, through the band and the grid, so the days read apart (#529). What sits in a day
  is set in from that rule, not from the column's edge under it, so a block has the same 1.5dp of
  paper either side and reads as centred in its day (#702).
- Column heads: the weekday in caps 10/12/700, tracking 0.6, `textFaint` (today in key ink). The
  date in `title` at 19/22 (today in pink). A past column's date is in `textFaint` (#732). Pressing a head
  opens that day. On a one-column grid it isn't pressable.
- The all-day band is closed by a 2dp key rule. Its chips are 18dp: the ink at 0.3 tint,
  blended, with the title at 9.5/15/800. An overlay chip shows its OverlayMark and no tint.
- **An event block** is one solid, calm fill: a flat tint of the ink (0.3 on paper, 0.32 on black
  stock; the comps' halftone read as a line pattern on a phone, #529), and a solid 3dp top edge in
  the ink (left off when the event continues from the day before). The whole block blends. The
  title is 10.5/12/800 in key ink, clipped, not ellipsised. On a phone it is clipped a word at a
  time (#650): each word on its own line when the column is narrow, a word too wide for the
  column cut at its edge (`Diplo / projek`, as the comp's `Chemis / lab`), never broken into a
  second line mid-word (`Diplom- / ski`). The start time at 9.5/12/600 in
  `textMuted` shows when the block is taller than 36dp. Pressed doubles the flat tint.
- **Clashes overprint.** Overlapping events are offset by 0.32 of the column (minimum width 0.4)
  and printed over each other, not squeezed side by side. The crossing shows as the mixed ink.
- **Past events print in graphite at half strength**, whatever their calendar. The half is the
  ink's (the screen at half its strength, the edge at half). The words are at full strength, the
  title in `textMuted` (#732).
- **Now** is a 2.5dp pink line, blended: solid on today's column and 0.35 on the others, moving
  each minute. Its pill in the gutter is 36×16, radius 8, pink, with the time at 9.5/800 in key
  ink.
- Overlays draw as 3dp rods at 0.5 in lanes at the column's edge: 8dp bare, 56–96dp with a title,
  and never more than 40% of the column.
- The hours outside the visible day are `surfaceMuted`.
- Tasks show inside their event's block (listed, a count, or inline as the block allows).
- A task due at a time is a TaskChip on the grid at that time (#531): 18dp, centred on its due
  time, on a scrap of `background` (radius `sm`), pushed below the one before when two would
  overlap. Where it lands on an event it is the square alone at the block's trailing end, so the
  event's title still reads.
- **Time that isn't free** (D-4, #471), when the layers sheet's Free time switch is on: a flat
  screen of key ink at 0.07 on paper and 0.1 on black stock, fainter than any event, so the free
  time left between is the bare paper. Each piece names itself (`Outside hours`, `Travel to
Office`, `Buffer`, `Rest`) at 9.5/12/700 in `textMuted` where the column is wide enough (day
  and 3 days) and the piece is at least 14dp tall: the morning's at its foot, by the working
  day, every other at its head. It is no target; a touch goes through it to the grid.
- **A trip there is no time for** (D-5, #471) prints the later event's 3dp top edge in `danger`,
  and its time line reads `10 min to get here, 30 needed` in key ink at 9.5/12/800.
- The band above the grid holds all-day events and the day's task count. Every task due that
  day is counted, a timed one as well as its mark on the grid (owner, 2026-10-14, #672), so any
  task opens the band. One line a day, always a count, even for one (owner, 2026-10-11, #631):
  the small square, ticked when every one is done, then `1 task` or `3 tasks` at 9.5/14/800,
  faint when all are done. A
  column narrower than 60dp at 1x (scaled by Text Size), a week's on a phone, prints the number
  alone, as an event's count does. The band never grows: pressing the count opens
  **DayTasksSheet** (`calendar/DayTasksSheet.tsx`), `Tasks · Tue 6 Oct`, the day's TaskRows with
  no date line (the name says the day) and a timed one's time after its detail, as in the agenda,
  open ones first (date-only, then by time) and done ones at the foot, and `New task`
  in the footer, which opens the task sheet due on that day.

**MonthView** (`calendar/MonthView.tsx`).

- The weekday row is 10/800 caps, tracking 0.6, closed by a 2dp key rule.
- Cells are hairline-edged. A cell outside the month is `surfaceMuted`, with its date in
  `textMuted`. In the compact month, a day outside it has its date in `textFaint` at 500, and a
  past day in `textFaint` at full weight (#732).
- Today's date sits in a pink pill collar (2dp), with the date in pink.
- In the full month, an event is a line: a 3dp ink rule down its leading edge and the title in
  `caption`, then `+N more`. In the compact month, events are 8dp ink dots that overlap and blend
  (dimmed to 0.45 when past or outside the month, still in their ink). A task is a 7dp square outline. An overlay is a 3dp bar at 0.6.
- Pressing a cell draws a 2dp key rule inset around it. The cell is the target.

**YearView** (`calendar/YearView.tsx`). Twelve months, two across. Each day is a `caption`
number. A day with events has a 1dp key underline under its number. Today has a 1.5dp pink ring,
and the underline sits inside the ring. The current month's name is pink. The month is the target
and pressing it draws a 2dp key rule over it.

**AgendaView** (`calendar/AgendaView.tsx`). Days as heads in `title` (today's in pink), each with
its overlay summaries, then its EventRows and TaskRows in time order. An empty day says so in
`textMuted` words.

**EventRow** (`calendar/EventRow.tsx`). A 48dp time column: the start at 15/800, the end and (in
search) the day in faint `caption`. Then the calendar's mark: a 5dp ink bar down the title's edge,
blended, on paper; a 14dp round swatch on black stock; an OverlayMark for an overlay. The title is
15.5/19/700. The detail line in `caption` 12/16 `textMuted` reads: overlay · calendar · place ·
tags · "overlaps X". A clashing event carries the clash badge: a filled pill, radius 8, "clash"
at 10.5/15/800 — `danger` with `textInverse` on paper, pink with `onAccent` on black stock. An
event's checklist shows as a count at the end of the title. The row has a hairline top, the floor
as its height, and `surfaceMuted` when pressed.

**Radar notifications** (#548). A notification's title is the sheet row's heading
(`Weekly sync overlaps Dentist`), and its body is the row's time, then any detail
(`Thu 22 Oct · 10:30`). At most three are sent at once, soonest first. They post to their own
Android channel, `Radar`, at default importance, so the phone can turn them off without turning
off event alerts. Pressing one opens the board's radar sheet.

**RadarSheet** (`calendar/RadarSheet.tsx`, #471). The radar button's sheet: `Radar · 2`, then
each problem soonest first, printed on the paper under a hairline. When it bites in faint `label`
figures, what is wrong as a `heading` (`Weekly sync overlaps Dentist`, `No time to get to
Client`), the detail and any note in `caption` `textMuted`, then its fixes as quiet pills that
wrap, each naming its event (`Move Dentist`, `Shorten Weekly sync`, and on an invitation `Decline
Dentist` and, on Outlook, `Propose a new time for Dentist`, #583). The row is not a target; only
its fixes are. No danger ink here: every row is a problem, and the board's edge carries the one
danger mark. Empty, it says `Nothing ahead in the next 60 days.` and what the radar checks.

**The radar button** is a quiet icon button with the `radar` mark (a scope, its sweep and a
blip). With alerts, the count follows the mark in `label` 800 key ink inside the same 44dp square,
never pink: pink is today and now.

**OverlayMark** (`calendar/OverlayMark.tsx`). A 4dp pill rod the height of a caption line, or a
hollow 6dp ring with a 1.5dp edge for an overlay with nothing on that day.

**EventPicker** (`calendar/EventPicker.tsx`). The Ask, Don't Guess sheet: the candidates as
EventRows, one tap each.

**SearchView** (`calendar/SearchView.tsx`). The query is a band like a Field: the name in caps,
the way out at the far end, the query as the value, closed by a 2dp key rule. The results are
EventRows with their day shown, and a tabular count in faint `label`.

### Editing an event

**EventEditor** (`calendar/EventEditor.tsx`). A tall sheet with a Cancel / Save header bar:
Cancel the `quiet` outlined pill and Save the `primary` plate, each 8dp in from its edge (#588).

- The title is the `title` TextField at 34/40.
- The calendar line: a 16dp swatch in the ink and the calendar name in `body` at 15/700 in key
  ink, its chevron in key ink too (#588: at 13dp in grey it read small beside the times).
- **When** sits between two 2dp key rules. The day, in `title`'s heavy cut at 20dp, tracking −0.5
  (the masthead figure's size; 14 read small beside the 40dp times, #588), and the all-day toggle
  sit on one line; when both don't fit (a 200% Text Size), the day keeps the line, on two at
  most, and the toggle goes under it at the trailing end, never cutting the day (#647). The day carries the 20dp chevron in key ink, turned up while its wheel is open: in key
  ink beside the blue figures, without it the day read as a heading, not a value (#561). Under
  it, the start and end times are figures at 40/44/800, tracking −2, in riso blue, blended, with
  a thin drawn arrow between them. They open the wheels in place.
- The tiles: a two-across grid of values divided by hairlines, each tile at least 58dp. A key in
  10.5/800 caps, tracking 0.8, names the value (Alerts, Repeat, Invitees, Colour) and the value
  sits under it at 700. The Notes tile is a reading too (#697): up to three lines of the note, or
  a quiet `Add notes`, that opens the `Notes` pop-up, one boxed multi-line field, focused. What is
  typed is kept as it is typed, so Done, a tap outside and Back all close it with the note kept.
- **Tags are rubber stamps**: `sm`-radius outlines at 1.6dp, 12.5/800, in a row that keeps the
  floor. "+ Add a tag" (a dashed stamp) shows only when the event has no tags. Once it has one,
  the row itself opens the tag list.
- The checklist is the event's tasks (EventTaskList): a dashed square for the next one, on an
  `Add a task` row in `textMuted` that opens the `New task` pop-up (#694): one boxed `Task` field,
  focused, and the primary Add at the trailing end under it, held back until there are words. Add
  or Return adds and closes; the head's quiet Cancel, a tap outside and Back add nothing. Each
  task's × kept, faint (`textFaint`) and small (14dp), in a full `MIN_TARGET` square. Removing a
  task is possible here without competing with ticking it. On a repeating event the checklist
  carries a note, "For Tue 14 Oct only, not every time it repeats.", because a checklist belongs
  to one occurrence of the series, and the reach of an edit is never left as a guess.
- **An event Kairos can only read** (a feed, or a mirrored calendar that refuses writes) opens as
  a record. The header holds only Close, and every value is a reading. The notice at the foot
  says why and names the calendar. The checklist stays (#544): tasks are the owner's, not the
  calendar's. The notice adds "Tasks you add stay in Kairos", and closing the record keeps them,
  since it has no Save.

- **Find a time** (#471) sits under When as one full-width tile: the `clock` key over `Next free
9 Oct 13:00` at 700, and a chevron. It opens **FreeSlotList** (`calendar/FreeSlotList.tsx`)
  inside its rule without scrolling When away: up to six hairline rows, the window's start in
  800 figures and `free until 17:00` in `caption` `textMuted`. A row is an action, not a
  choice: it moves the times above and closes. The radar's `Move` opens the editor with it open.
- **Your reply** (#583; the owner's pick, 2026-10-10) takes Find a time's place on somebody
  else's meeting this account can answer: the `check` key over the three answers as a
  **Segmented** row (`Accept` · `Maybe` · `Decline`), the one given printed solid, none while it
  awaits one. An answer goes when pressed, not on Save. On Outlook alone, **Propose a new time**
  is Find a time's tile and list under it: the time pressed goes with Maybe, keeping the event's
  length, and `You proposed Thu 15 Oct 13:00–14:00` follows in `caption` `textMuted`. Why the
  last reply didn't go is a quiet Notice, after the parse's undo.
- **Why a time isn't free** (#471), while the layer is on, is a quiet Notice after any clash:
  `In the travel time before Client (30 min).`

**RepeatList**, **AlertList**, **TagList**, **ScopeList**, **EventColourList**,
**CalendarChoiceList**, **InviteeList**. Choice lists, on a pop-up (InviteeList in place). Each row is
a ChoiceMark and a label on a hairline. The zero choice (Never, No alert, No tags, The calendar's
colour) sits first, under a 2dp key rod. TagList's field placeholder is "Add a tag".

**DefaultAlertsPicker**, **WorkingHoursPicker**, **DisplaySheet**, **FreeTimePicker**. Settings
choices, drawn the same way: ChoiceMarks, Switches, Wheels and Segmented pills on hairlines. The
layers sheet's Free time switch comes after the overlays and is toggled in place, as a layer is.
FreeTimePicker (#471) is three rows of pills, the unit in each row's name so the pills can be
bare figures five across at 320dp: travel (`None 15 30 45 60`), buffer (`None 5 10 15`) and rest
(`Off`, `After 2 h`, `After 3 h`).

### Tasks (#467)

**TaskRow** (`calendar/TaskRow.tsx`). A large 22dp ChoiceMark in its own target (36dp wide, with
slop to the floor) so ticking never opens the task. The title is `heading`, two lines at most,
faint and struck through when done. The detail line in `caption` 12.5/16 `textMuted` reads the
due date, or the event and its start with a 9dp dot in the event's ink. An overdue task's line
and square are `danger`. Hairline top, 48dp tall. A task with notes (#762, owner through `shape`,
2026-10-19) ends that line in the editor's `note` glyph, 13dp in `textMuted` after a `·`, or has the
glyph alone on the line when there's nothing else to say, and `has notes` ends its spoken name.

**The Tasks tab** (`apps/mobile/app/(app)/tasks.tsx`). The masthead "Tasks" with "N open" beside
it. Groups in the order a person asks: **Overdue** (its head in `danger`, the word carrying it as
well as the ink), **Today**, one group per later date, **No date**, then **Done**, collapsed at
the foot behind a chevron. Each head is `title` with a tabular count in faint `label`. Done tasks
stay here whatever the board's Done tasks setting says. Done's head ends in `Clear`, a `plain`
button level with the word `Done` (#535). It opens **ClearDoneSheet**, which works like
ClearCalendarSheet: `Delete N tasks` in `danger` beside `Cancel`.

**Task groups** (#537, ADR-028). The person's own groups come **first**, in their order, above
the date groups (owner, 2026-10-08). Each head looks like a date head and ends in a `plain` `Edit`,
the way `Clear` ends Done's. A task in a group is listed there and nowhere else. Its line gives the
whole due date (an event's task: `Chemistry lab · Tue, Oct 6 · 14:00`), because no head above it
says the day, and an overdue one is `danger` on its own row. The date groups below hold the tasks in
no group. A group with nothing open keeps its head, and a hairline row in muted `caption` reads
`Nothing open.`, so it can still be renamed or deleted. Done tasks stay together under Done.
A group can also be made on its own (#591): a quiet `New group` pill, its words alone, opens
**NewTaskGroupSheet**, Edit group's sheet without Delete: a Name and `Make`, held back while the
name is empty. The group shows as an empty head. A name a group already has makes nothing. The
pill and the round `+` (New task) are one pair, level on their centres and 8dp apart. They sit
beside the name where the name at full size, its count and the pair fit, and on a row of their own
above it otherwise, as on the month, so `Tasks` is never squeezed. Before, a plus in the pill read
as two pluses beside the New button, and the two sat top-aligned at different heights (#627).

**TaskGroupSheet** (`calendar/TaskGroupSheet.tsx`). `Edit group`: the Name field, Save held back
while it is empty, and Delete as a `danger` outline at the foot. Delete asks in the same sheet:
`Delete group`, a sentence saying the tasks stay (`Its 3 tasks stay in Tasks, under their dates.`),
and `Delete Work` in `danger` beside `Cancel`, which goes back to editing.

**TaskChip** (`calendar/TaskChip.tsx`). A task on the board: a small square mark and the title in
`caption`, faint when done. In the band if it has only a date, on the grid at its time if it has
one, and the square alone where that lands on an event.

**TaskSheet** (`calendar/TaskSheet.tsx`). Title, Group, due date by wheel, Delete as a `danger`
outline. Turning **Due** on sets today and opens nothing, so the Date row and the **Time** switch
are in view together: a docked date wheel covered the switch, and nobody found the time (#590).
The Date row opens the date wheel, and turning Time on opens the time wheel. The **Group** row reads the group's name, or `None`, and opens **TaskGroupList**
(`calendar/TaskGroupList.tsx`) under itself, as the editor's Tags row opens TagList: the `Make a
group` field on top, `None` closed off with the rod, then the groups as radios wearing
`ChoiceMark`'s ring. The field (`Make a group`) has a quiet `Make` beside it, held back while it is
empty (#591). A typed group is chosen by `Make`, by leaving the field, or by the sheet's Save, which
makes a name still in the field: before, a Save pressed straight from it lost the name. A chosen
new group is drawn as the last row, and it is made only when the task is saved. A name a group
already has picks that group. The last row is **Notes** (#762): the event editor's Notes tile as
a Disclosure. It reads up to three lines of the note, or a muted `Add notes`, and opens the same
`Notes` pop-up, one boxed multi-line field, focused and kept as typed. Line breaks are kept, so a
shopping list stays a list, and a note of nothing but space is no note.

### Overlays (#470)

**OverlayBar** (`calendar/OverlayBar.tsx`) and the overlay rods above. An overlay is someone
else's time laid over yours. It is always a rod or a ring, never a screen, so it can't be
mistaken for your own event.

Any calendar can be one (#655, ADR-033). The calendar's edit sheet has an **Overlay** switch
under the palette, applied at once like the colour. Subscribe has the same switch under the
address, on by default. Import's calendar list ends in a **New overlay calendar** row: led by
an OverlayMark in `textMuted`, it is a destination like the rows above it. Each says the same
thing in a `caption` `textMuted`: it is drawn beside your events and is never a clash or busy
time.

### Settings and accounts

**The Settings tab** (`apps/mobile/app/(app)/settings/`). Each page is a Masthead over a
**LinkList** (`components/LinkList.tsx`): rows printed straight on the paper, a hairline above
each and one under the last, at least 64dp tall. The label is `heading`, the current reading
`body` `textMuted` (tabular), a problem `body` `danger`. A 16dp chevron in `textMuted` sits at
the end. Pressed is `surfaceMuted`. With `underRule`, the first hairline is left off, because a
masthead's rod already closes the band above it.

A row that pairs a sentence with a button (Account's Password) puts the button under the
sentence, at the trailing end, when the two don't fit a line: beside it at 200% the sentence
broke mid-word (#647).

**CalendarList**, **AccountList**. LinkList-style rows: a swatch or account name, the reading,
and a failure said in `danger` words in place of the reading. A removable calendar or account
ends in a `danger`-outlined close.

### Plans and offers (#717)

Owner through `shape`, 2026-10-19. All of it waits behind `EXPO_PUBLIC_PAYWALL=on`, which no
build sets until buying works (#713, #714).

**Settings › Plans** (`app/(app)/settings/plans.tsx`) is the index's sixth row, above Account,
reading the plan (`Free`, `Personal · renews 3 Nov`). The page puts **Your plan** in a Field only
when it says more than the list's own mark does (when it renews or ends, or that it comes through a
group). Otherwise the list starts under the masthead's rod with no hairline of its own
(`underRule`, as on the index). Then comes
**PlanList** (`plans/PlanList.tsx`): Free, Personal and Organisation printed straight on the
paper between hairlines, the name in `heading` and each thing it adds on its own muted `body`
line. The caller's row says **Your plan** in words at its trailing end. Lifetime is Personal's
row, Institution Organisation's. There are no cards, badges, prices or pink. Prices and Buy come
with the stores. Organisation is described and never offered on a phone (§9.4). Only what is
built is listed (`plans/plans.ts`).

**OfferSheet** (`plans/Offer.tsx`) rises where a limit is met: a third account, a roster past the
plan's people, the radar. Its title says what was met (`More than 2 accounts`), and one sentence
says which plan lifts it. The footer has a quiet **Not now** and a primary **See plans**, which
opens Settings › Plans. It only ever opens from a press, never on launch, and it undoes nothing.
**OfferPlane** is the same offer on a pop-up inside a sheet: free time on Show. Its head names
the row (`Free time`) with Not now as the way out, and See plans sits at the trailing end under
the sentence. Answering a link, subscribing to a feed and exporting never meet either (§9.3).
With the paywall off, the API's own refusal of a third account is stated on Settings › Accounts
as the plan, not as a moment to wait: `Google wasn’t connected. Your plan has no room for another
calendar account.` (#817). It names no count, since accounts kept past a downgrade outnumber it.

### Scheduling (#362, #364, #365) and availability (#468)

**The Schedule tab** (`app/(app)/schedule/index.tsx`). Five steps, one at a time: When,
Sessions, Rooms, Rules, Check (#538). A step rule sits under the masthead's rod and outside the
scroll. Each step is a 3dp bar over its name, set at the tab bar's 11.5/700 and capped at 1.2×.
Bars are key ink up to the current step and hairline after it. A step with something to fix is
`danger`, and its spoken name says the count. Each bar is a tab with a target at least 44dp tall.
The footer is closed by the 2dp rod. It holds a plain `Back` and a primary `Next: Rooms`. On
Check it holds Check the job, with the last check's sentence above the row. When `Back` and the
action don't fit one line (a 200% Text Size), the action goes under `Back` at the trailing end,
as a sheet's footer does (#647, #816). Check recaps the
steps as a LinkList over the People roster. When opens on `Job name` (#688), a boxed field like a
room's Name, over the first and last day. It is kept on this device with the job, and the link's
name and the published calendar's start from it. Naming the job is not an edit: a check holds.

RuleList, RoomSheet, SessionSheet and CoverSheet are choice lists and fields on hairlines, with
the zero row under a 2dp key rod. A rule's priority reads as a word beside it.

**JobProgress** (`schedule/JobProgress.tsx`). One sentence over a hairline track, with a 2dp key
ink line growing across it as the time budget is used. Not a filled bar.

**RankComparison**, **SessionTimetable**. The job result: sessions drawn as key-ink members on
the time grid's geometry, with the comparison in tabular figures.

**Optional people (#489, ADR-027).** SessionSheet takes them as a second paste, Optional, under
People, with "N optional" under it once there are any. A name in both lists is required. The
session row reads `90 min · 2 people · 3 optional`. On the result, a row's muted line counts
who comes, and a line in ink under it says who can't (`Cleo and Dan can't come`, a count past
three). How it went opens with the same fact as a sentence, above the rules, since attendance
outranks every Try-to rule.

**PublishSheet**, **PublishedFeed**, **WithdrawFeedSheet**. The feed's address as a value, Copy
as a quiet button, and Withdraw as a `danger` outline at the foot after a sentence saying what
withdrawing does. Pressing the address opens the share sheet, or copies it where there is none,
with the `surfaceMuted` press fill a list row has. It is shared as text, so the iPhone never offers
to subscribe the coordinator's own phone (#593).

**EmailRosterSheet** (`schedule/EmailRosterSheet.tsx`, #580; the owner's pick, 2026-10-10). A quiet
`Email a group` beside the link's Share on Check, and beside a live feed's Share, opens it: `Email
the link` or `Email the feed`. Two hairline lists, the editor's construction: GROUP, the
coordinator's groups as single choices with `New group` last, which opens a Group name and a
People field for pasted lines (`One a line: name, email`) with a quiet `Choose a .csv file`; and
PEOPLE, the chosen roster as ticks, each name over its address in muted ink. Someone with no
address is listed, indented past the marks, and can't be ticked. Each email's outcome sits at the
row's end in `caption` (`Sent`, `Delivered`), a failure in danger ink with its reason (`Bounced:
Mailbox full`). The primary counts who is ticked (`Email 12 people`), then becomes Done.

**The unsubscribe page** (`app/unsubscribe/[token].tsx`, #580). Outside the shell like the
availability link: `Unsubscribe` over the 2dp rule, one sentence saying what it stops, and one
primary button. Nothing happens on load, since mail scanners follow links. Done is a `heading`
sentence.

**The Published list** (`app/(app)/schedule/published.tsx`, #542). A quiet `Published` pill in the
Schedule tab's masthead opens it. It is pushed over the tab, as the result is. Each live feed
is a settings group under its name, set at 21dp heavy like the result's section heads, with
`PublishedFeed` below it. The sentence there gives the version and when it was published. There
are no version pills and no caption (`note={null}`), because the job isn't being made there.
Withdrawing takes the feed off the list.

**Collecting availability** (#469). Check's People section asks for it with a quiet button
under its head and above the roster. It reads `Ask for availability` with no link yet,
`Share availability link` (with the export key) once there is one, and `Make a new availability
link` after the link closes. The head's reading becomes `2 of 5 answered`. Each person stays one
hairline row, with a last column, at least 72dp wide and set right, reading `Answered` in ink or
`Not yet` (or `Other dates`) muted. Answers whose name is nobody's in the job are a LinkList
group, **Answers to match**, above People, each row reading `Which person?`. The answers are
read again whenever Check opens, when the app comes back to the front, and on a pull, which only
Check offers; its spinner is key ink on `surface`, not the platform's colour (#624). They are read
against the job's dates alone, so an error elsewhere in the job doesn't hide who answered (#625).
**AvailabilityLinkSheet** has a lead saying the link is for everyone and its hours bound the job,
then Link name (the job's name, or `Availability` with its dates) and Daily from and to as Disclosures that open time wheels on a pop-up, a
muted caption, and Cancel with `Make the link`. **AnswerMatchSheet** is CoverSheet's construction
as a single choice: `Nobody in this job` as the zero under the rod, then each person with their
session count, and a filter past eight. New job is a quiet button on When, under a muted line
saying the job is kept on this device. It is not in the masthead, where two pills broke the
title at 390.

**AvailabilityGrid** (`availability/AvailabilityGrid.tsx`). Busy time is a solid `borderStrong`
plate. Free time is bare paper. The head is closed by a 2dp key rule. A shared availability link
shows busy and free only, never titles.

**Rather not** (#383; the owner's pick, 2026-10-10). A time someone could do but would rather not
is cut, not printed: the same member outlined at 1.5dp in `borderStrong`, hatched at 45° in
`border` hairlines, fused down a run like busy time, and named `RATHER NOT` at its start on a
scrap of paper (two lines in a phone's column). A **Segmented** `Mark` switch above the grid,
`Busy` · `Rather not`, picks what a tap, a drag or a day's header paints; a slot holds one mark,
so painting one takes the other off. The sent line adds `Rather not for 1 h 30 min.`

**Respect people's preferred times** is the fifth Try-to rule in RuleList. Once it is on, a
`caption` `textMuted` line under it says whose rather-not times it weighs (`Weighs the times Ana
and Ben would rather not have, from their answers.`), or that nobody has marked any yet, so it
has nothing to weigh.

**Sharing a calendar instead** (#525, the link page). Under the intro and above the grid sits one
line: `Use Kairos?` in muted ink, with a quiet `Share your calendar`. Once the calendar is shared,
the line reads `You’re sharing your calendar with this.` with a quiet `Stop sharing`. The grid
stays below either way. **ShareCalendarSheet** (`availability/ShareCalendarSheet.tsx`) opens with
the consent sentence (busy times over the dates, every calendar except subscribed ones, never what,
where, notes or calendar names). Signed out, it then offers SignInSheet's construction: Email,
`Email me a code`, the code slots, and `Continue with Google` quiet under a hairline, with a muted
caption that it's for people who already use Kairos. Signed in, it says who in muted ink, and the
footer's primary is `Share busy times`.

### Tutorials (#609)

**TutorialSheet** (`tutorial/TutorialSheet.tsx`, owner through `shape`, 2026-10-17). Calendar,
Tasks and Schedule each show three slides on a Sheet the first time the tab is opened, once the
tab has drawn its own content and **only when no other sheet is open** (`useOpenSheetCount()`
in `Sheet.tsx` counts the visible ones). Settings has none. The head is the tab's name in `title`
with a plain ✕ (`Close tutorial`). The footer holds the step bars at its leading end: a 3dp bar,
18 wide, per slide, `borderStrong` up to this one and `border` after it, the Schedule tab's step
rule drawn small. Plain Back (missing on the first slide) and primary Next, or Done on the last,
are at the trailing end.

**One way out, and it is final.** Done, ✕, the scrim and Back all mark the tutorial seen on this
device, so there is no "Don't show this again". Settings › System › Tutorials has **Show tutorials
again**, which brings all three back and is held back while none has been seen.

The slides sit side by side in one row that moves (`duration.base`, ease-out; it jumps under
Reduce Motion), so the sheet is as tall as its tallest slide and never jumps. They turn by swipe
(the board's `SwipePager`), Back and Next, and the arrow keys on the web. Nothing turns by itself.

A slide is a **scene**, then a `heading`, then the body in `note` muted. A scene
(`tutorial/tab-tutorials.tsx`) is a still print of the tab's own parts at their real size: the
board's date head, ViewPills, NewFab, TaskRows, the step rule, Segmented. It sits on the
`background` stock in a hairline frame at `md` radius and at least 184 tall. Event blocks are
inks at their board tint, with a 3dp top edge. Nothing in a scene can be pressed, focused or read
(`pointerEvents="none"`, `aria-hidden`, `inert` on the web), so the only controls are the sheet's own. A scene is
never a screenshot: it is redrawn from the components, so it changes when they do.

### The tab bar

Four tabs closed by a 2dp key rule on top. The labels are 11.5/700, sentence case, all sized
together. The active tab sits on a pink disc at 0.55 on paper and 0.75 on black stock, blended.
There are no caps labels above the tabs.

### The app icon (#595)

**Two drums** (owner's pick from six comps, 2026-10-10): a K in Bricolage Grotesque's Display 800
cut, set at 600 of a 1024 square, in key ink, over a pink K printed 34 right and 26 down, off register.
On Overprint the key multiplies over the pink. The iPhone's night icon is the same print on Black
Stock: the key screens over `#FF5CC2`, so where they meet it reads pale pink. Android's adaptive icon
draws the mark at 0.7 on a paper background, inside the 66dp safe circle, and its themed icon is the
key K alone. The splash is the mark at 160 wide on paper, or on the black stock at night. The favicon
is the light icon at 48. There's no grain: at 60px it reads as dirt. The source is `assets/icon.svg`.

### The Today widget (#718)

The home-screen widget answers "what am I doing next" (owner's `shape`, 2026-10-19). It's printed
on the paper, Overprint by day and Black Stock by night, following the phone, with no grain.
`src/widget-day.ts` works out every word; the widgets only draw (`src/widgets/`).

- **Small** leads with one event. `NOW` or `NEXT` in 11/heavy caps, tracking 0.8, in `textMuted`.
  Under it, a 3dp rod in the event's calendar ink beside its start, a 34 heavy figure in riso blue
  (`inkFor`'s Blue), tracking −size/24. Then the title in key ink on two lines at most, and a
  muted `then 16:30` when another event follows.
- **Medium** sets today's date as a figure, 44 heavy in pink (today, as the Spot Colour Rule has
  it), with the weekday in caps under it. A 2dp key rule stands between that column and the day.
  The day is three rows, each a 16dp ink rod, the start at 15 heavy and a one-line title, both in
  key ink. Riso blue holds AA only as large type (4.4:1 on paper), so no figure under 18 is blue.
  `+2 more today` in caps closes the rows.
- **All-day events** are one line on medium, `ALL DAY ·` in caps and the title as written
  (`+1` for more). They're never "next", and small leaves them out.
- **States.** Once today's events have ended: `Nothing else today`. With nothing at all today:
  `Nothing on`. Either way, tomorrow's first event follows under `TOMORROW`, timed before
  all-day. Before Kairos has laid a timeline down: `Open Kairos to see your day`.
- **Taps.** An event opens that occurrence on the board (`kairos://widget?event=…&at=…`), and
  anywhere else opens the board on today. Small opens what it leads with.
- **Type.** Android prints Bricolage, copied into the app by the widget plugin. The iOS extension
  can't load the app's fonts, so iOS sets the widget in San Francisco, heavy and tightly
  tracked. It's the one place Kairos prints in the system face.
- **Time.** iOS gets a timeline that changes at every start and end and at the next two
  midnights. Android has no timeline, so Kairos keeps one on the phone and sets an alarm for
  its next change: the widget is drawn again at every start and end and at the next two
  midnights, with Kairos closed (#827), and every 30 minutes besides. Opening Kairos, or a
  change to the calendar, lays both down again.
- Hidden calendars and overlays are left out, as the board leaves them out. Tasks aren't shown.
  Custom widgets (Personal) are deferred to P8+ (#718).

### The Live Activity (#719)

The next event on the iPhone's Lock Screen and in the Dynamic Island (owner's `shape`,
2026-10-21). `src/live-activity.ts` picks it and works out every word, and
`src/widgets/live-activity.ios.tsx` draws it. The type is San Francisco, heavy and tightly set,
for the Today widget's reason.

- **Which event.** The small widget's lead: the earliest-starting timed event, not yet ended, on
  your own shown calendars. Never an all-day event or an overlay's. Not bound to today, so at
  23:30 a train at 00:15 is next.
- **When.** From **an hour** before it starts until it ends. It's **on by default**, with a switch
  on Settings › Notifications (iPhone only).
- **Two phases in one activity.** `NEXT`, in 11/heavy caps in `textMuted`, counts down to the
  start. From the start, `NOW` in pink (the spot colour's "now") counts down to the end. The
  event's start is the activity's `staleDate`, so iOS makes the switch with Kairos closed. Both
  countdowns are SwiftUI timers and tick on their own. There's no progress bar.
- **The banner** is printed on the paper, Overprint by day and Black Stock by night. On the left:
  the phase, then a 3pt rod in the calendar's ink beside the start in a 34 heavy figure in riso
  blue, the title in key ink on two lines at most, and one muted line with the location and
  `then 16:30` joined by `·`. Each part is left out when there's none, and "then" is the same
  day's only. On the right: `STARTS IN` or `ENDS IN` in muted caps over a 22 heavy countdown in
  key ink.
- **The Dynamic Island** is always black, so it's printed in Black Stock's inks.
  - **Compact:** the rod and the start at 14, or `NOW` in pink once it's on, with the countdown
    trailing.
  - **Minimal:** the rod alone.
  - **Expanded:** the phase, rod and start at 22 leading, the countdown trailing, and the title
    and the muted line along the bottom. The bottom, not the centre, because the centre is the
    narrow strip under the camera.
- **Taps** open that occurrence on the board, by the widget's link.
- **What iOS allows without push** (no APNs key yet):
  - Starting needs Kairos in front, so an activity appears when Kairos is open in the hour
    before an event.
  - Once running, it's **updated** onto the next event rather than ended and started again, by
    Kairos or by the radar's background task with Kairos closed.
  - A `NOW` countdown nobody moves on stops at 0:00 until Kairos, that task or iOS's eight-hour
    cap ends it.
  - Swiping it away is respected for that event, until Kairos is next launched.

### Add an event by voice (#720)

"Add an event in Kairos" opens the **new-event editor, filled in**, and Save is the
confirmation (owner's `shape`, 2026-10-21). No new surface: the editor is the one the board
already opens, and a sentence is read the way its Title reads one (FR-12).

- **iOS:** an App Shortcut, "Add an event in Kairos" or "New event in Kairos". Siri asks "What's
  the event?", then opens Kairos on `kairos://new?text=…`. A phrase can't carry the sentence
  itself, so it's two steps.
- **Android:** a launcher shortcut, **New event**, on Kairos's long-press menu, with the app's
  own icon. It opens the editor with the Title focused, so the keyboard's mic can take the
  sentence. Android has no voice route for a third-party app to create an event.
- **What the sentence fills:** the title, and the day, times and place when the parser can read
  a day and a time. Otherwise only the title, at the working day's start, today.

### Share-sheet capture (#721)

Text or a link shared to Kairos from another app opens the same **new-event editor, filled in**,
and Save is the confirmation (owner's `shape`, 2026-10-21). There's no screen of its own: the
iOS share extension hands the share straight to Kairos.

- **The first line** is read as the sentence: title, day, time, place and length where they
  parse.
- **Every later line goes into Notes**, as it was, and then **every link**, one a line. The
  editor has no URL field.
- **A link on its own** has no sentence, so the editor opens with the Title focused and the link
  in Notes.

## 8. Do's and Don'ts

### Do

- **Do** print calendar colour as ink: blended with `blend[scheme]`, screened for events, with
  key-ink type on top.
- **Do** close every band with a 2dp `borderStrong` rule and divide items with hairlines.
- **Do** keep pink for today and now: the numeral, the rings, the now line, the active tab, the
  masthead figure.
- **Do** make anything pressable a die-cut pill with a 1.5dp edge, and make the selected one the
  key plate.
- **Do** print lists straight on the paper.
- **Do** put grain inside every new window.
- **Do** set compared figures in tabular figures and format every time through `clock.ts`.
- **Do** give every small drawing a target that meets `MIN_TARGET` (44 iOS/web, 48 Android).
- **Do** ask when a tap could mean more than one thing.
- **Do** say danger in words beside the ink.
- **Do** print past events in graphite at half strength.

### Don't

- **Don't** fill a shape with a calendar colour opaquely, except a ColourPalette swatch.
- **Don't** set white type on an ink or on pink. It is key ink, per the contrast nudges.
- **Don't** use pink as a link, brand or highlight colour, or as type under 19dp.
- **Don't** put rows on cards or plates, or add a second fill colour for chrome.
- **Don't** add shadows. The New button's soft ambient drop is the only one. Never use a hard
  offset shadow.
- **Don't** use gradients, except the wheel's fade masks.
- **Don't** put a caps label above a heading as an eyebrow or category label.
- **Don't** use glyph or emoji icons. Draw them in `Icon`.
- **Don't** use a third rule weight.
- **Don't** invert the day palette for night. Black Stock has its own inks.
- **Don't** revert an NFR-6 nudge to match a comp.

### Knowing exceptions to the target floor

These drawings are smaller than `MIN_TARGET` by intent. Each one says why:

- **A month chip or dot isn't a target.** Its cell is (The Cell Is The Target Rule).
- **A year day isn't a target.** Its month is.
- **The all-day chip on the week board is 18dp.** The band is a strip on a dense board, and
  any event it holds is also reachable from the agenda and the day view. Recorded as a
  known shortfall, not a pattern to copy.
- **The editor's all-day toggle and slim rows are 24dp**, inside the When block, where the full
  row beside them is a full target.
- **The editor's colour dot is 24 on the web** (#735). On a phone its slop takes it to 46, but the
  web has no slop, and growing the box itself would draw a 46 focus ring off the sheet's edge
  round a 16dp dot. 24 is WCAG 2.5.8's floor.
- **An event block shorter than a target** is read against `MIN_TOUCH_MINUTES`, so the tap
  band meets the floor even where the drawing doesn't.
