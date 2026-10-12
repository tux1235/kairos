# ADR-024 — The visual world is Overprint (light) and Black Stock (dark)

- **Status:** Accepted — chosen by the team on 2026-10-05 (relayed by the owner)
- **Date:** 2026-10-05
- **Deciders:** Dev A (owner of `packages/ui`), with the team's choice from the design gallery
- **Related:** SSD §7.4, §10 (light and dark), NFR-6; issue #507; supersedes the Tension world
  recorded in `DESIGN.md` and `PRODUCT.md` (2026-09-02)

## Context

The team wanted to see Kairos in other designs before the closed beta (P7). Two rounds of comps,
all four key screens each (Week, Month, the event editor, Tasks), went into one gallery
(<https://claude.ai/artifact/7suV7pWd5rdj3sQuxGi8tz>): five open directions, then five variations
on the one the team liked. On 2026-10-05 the team chose **Overprint** for light mode and **Black
Stock**, its night version, for dark mode, and asked for the app to look exactly like the comps.

`PRODUCT.md` called Tension's tokens binding. A new world is a decision of record, not a token edit.

## Decision

1. **Light mode is Overprint**: a risograph print on off-white paper. Calendar colours are riso
   inks printed as halftone screens with a solid top edge, multiplied into the paper so overlaps
   show through each other. Black is the key plate: 2dp rules, the selected pill, the primary
   button, the FAB. Fluorescent pink is the spot colour, and is kept to today, now, the poster
   numeral and the active tab. The paper carries a fine grain.
2. **Dark mode is Black Stock**: the same print on black paper. The inks are lifted a step and
   screened (overlaps add light), and the key plate turns white.
3. **The face is Bricolage Grotesque** (SIL OFL), shipped as static instances cut from the
   variable font at three optical sizes (`apps/mobile/assets/fonts`), because React Native cannot
   set variable axes.
4. **Stored calendar colours do not change.** The ten palette hexes stay in the database and the
   provider mappings. `inkFor` turns each into its riso ink on the stock being shown, so there's
   no migration and no contract change.
5. **Icons are the comps' stroked set, drawn with `react-native-svg`.** That's a native module, so
   **a build from before #507 cannot run `main`** once it lands. New iOS and Android builds go with
   the redesign.
6. **Paging Day, 3 days and Week** is a swipe on the board, plus a tap on the poster numeral for
   today (and the same through accessibility actions). The header keeps only Search and the layers
   button, as the comp draws it.
7. **NFR-6 still holds.** Where a comp colour missed WCAG AA it was nudged as little as possible:
   the third ink (`#7D7983` → `#6E6A74`), the spot pink as large type and graphics (`#FF48B0` →
   `#F7409F`, 3:1), the now reading's pill (white → key ink on pink), and the red as text
   (`#E8384F` → `#CF2C45`). The calendar-colour test now asserts the event's type against its own
   screen in every ink on both stocks, instead of a 3:1 mark against the bench. In this world a
   calendar's colour is never a mark that has to be read by itself.

## Why

The team compared ten worlds on the same four screens with the same week of data and picked this
one. Overprint holds a dense week without boxes: halftone screens let clashing events show
through each other, and hairlines plus one 2dp key rule carry the structure. Black Stock keeps the
same grammar at night rather than inverting it.

## Trade-offs accepted

- A native module (`react-native-svg`) in exchange for the comps' exact icons: every phone needs
  a new build.
- A full-screen grain layer with a blend mode, on every screen and inside every sheet.
- Five small colour departures from the comps, to keep NFR-6 (above).
- Swipe paging is less discoverable than buttons. The tap-to-today numeral and the accessibility
  actions are the fallbacks.

## Departures from the comps

These were found against the comps in the finish review (#507, 2026-10-06) and kept on purpose:

- **An event's task keeps its ×**, faint and small. The comp draws none, which would leave no way
  to take a task off an event from inside it.
- **"+ Add a tag" shows only when the event has no tags.** Once there are some, the Tags row opens
  the list.
- **Done tasks stay folded on the Tasks tab**, under a Done head, rather than listed in full.
- **The editor keeps its "For Tue… only" note** when one week of a series is open, because the
  scope of a save must be visible before it's made.
- **An event's checklist is a count on its row** in the agenda and the month's day list (☐ and the
  number still open), the same as on the week. The comp lists only events there, so the checklist
  is ticked in the event or on the Tasks tab, not from the list.
- **The year marks today with the month's ring**, scaled to its cell. A busy day's underline sits
  inside the ring. Only today's own month has a pink name.
- **A list set straight under a masthead's rod draws no hairline above its first row**
  (`LinkList`'s `underRule`, Settings), so the two rules never double up.

## Amendment: arrows on the phone and the way up (2026-10-10, #589)

The owner, after the device pass: the phone had no arrows, only the swipe, and the first design's
way up was missed. Decision 6 is amended:

- **Day, 3 days and Week carry the pager's two arrows on every pointer**, not only a mouse (#563).
  With Search, layers and the radar they take a row of their own above the numeral, as on the
  month, so the weekday and its meta keep the width beside it. Swiping still pages.
- **A way up a level, named for where it goes**: `‹ Week` on Day and 3 days, `‹ Month` on Week,
  `‹ Year` on Month and Agenda, at the leading end of that row, drawn as a page's Back is
  (`plain`). It keeps the date in view. Android's Back climbs the same ladder while the calendar
  tab is in front, and leaves from the year as before. The year has none.
- The view pills stay.

## Amendment: pickers and choices pop up (2026-10-12, #657)

The owner asked for the date wheel and the This event / All events question, and every such
choice, to pop up in the middle of the screen over a blurred background, the way Apple's do.
They close on a tap outside or on their own Done. A picker docked at the foot of the editor read
as more form, and a list opened in place pushed the form about. So:

- **A choice inside a sheet is a centred card**: the wheels, the Repeat, Alerts, Calendar,
  Colour and Tags lists, and the occurrence question, in the editor, the task sheet and the
  Schedule tab's sheets. Invitees, Find a time and Propose stay in place: a small form and two
  sets of slots, not one value.
- **The card is opaque paper**, grained, with the sheet's 2dp key rod and 18dp corners. It is
  not frosted glass: the world stays print. The depth is a **real blur of the sheet behind**
  (`expo-blur`, handed to `packages/ui` by the app), tinted lightly with `scrim`. This is the one
  blur in the world, and a third exception to "flat" beside the sheet and the New button.
- **Outside the card means "not now"**: a wheel keeps what it was turned to, as Done does; the
  occurrence question closes with nothing saved and the edit still open.
- A build without the native blur falls back to the dimmed scrim alone.

## Revisit condition

Revisit the grain if scrolling the week board drops below 60 fps on `kairos-pixel-7` or the
iPhone with it on and holds 60 with it off. Revisit swipe paging if the closed beta (P7) shows
people unable to change week without help.

## Consequences

- The redesign lands on `main` one screen at a time (#507), foundation first. Main looks mixed
  for a few days, and no device build is made until it's done.
- `DESIGN.md` was rewritten from the built world in #507's last PR (2026-10-06). It records the
  intent and `packages/ui/src/tokens.ts` is the build; when they disagree, both are fixed together.
- Tension's two product-level rules (`field` as a loaded member and `accent` as the cord) no
  longer apply. The new ones: colour is ink on stock, black is the key plate, pink is the spot.
