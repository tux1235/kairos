/**
 * The one clock reading in Kairos: **00:00 to 23:59**, two digits, never AM/PM.
 *
 * A single formatter rather than three identical ones, because "what time does this product
 * show" is one decision and it is taken here. The grid's hour rails, the now reading, an event
 * block's range, the editor's rows and the picker's list all set the same reading, and a board
 * whose gutter says `09` while its sheet says `9 AM` is two clocks.
 *
 * **Why 24-hour rather than the locale's own cycle.** A timetable is read down a column: `09:00`
 * and `21:00` are the same width and differ in one glyph, where `9 AM` and `9 PM` differ in a
 * letter carried at the far end of the reading — and in a 12-hour locale the two are only told
 * apart by that letter. It is also what makes the hour wheel one column of 24 unambiguous rows
 * instead of a column plus a day period. This is a product decision, not a locale one; the
 * locale still chooses the digits and the separator.
 *
 * `hourCycle` rather than `hour12: false`: `hour12` selects `h24` in some engines, which writes
 * midnight as `24:00`. Hermes ships a partial `Intl` on Android and may ignore `hourCycle`
 * altogether, in which case the reading falls back to the locale's own — the same reading this
 * file replaced, so a partial engine loses the improvement rather than breaking.
 */
export function clockFormat(locale: string | undefined, timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
}
