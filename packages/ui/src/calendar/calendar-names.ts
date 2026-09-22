/**
 * Telling two calendars with the same name apart (#250, FR-2, NFR-6).
 *
 * Two calendars called `Work` — one in each of two connected Google accounts — draw as two
 * identical rows with two identical accessible names, in the editor's picker and in
 * Settings → Calendar alike. Nothing on either row says which is which: not the colour mark, which
 * is a colour and not a name, and not the row's own words. A person choosing where an event goes
 * is guessing, and a screen-reader user hears the same sentence twice.
 *
 * This is the defect `AccountList` already answers one screen over, where an account leads with the
 * address it is signed in as because `Google` twice names neither of them (#211).
 *
 * **The qualifier appears only where a name repeats**, which is what this file decides. Putting
 * `Google` under all ten of an account's calendars would say nothing nine times to disambiguate
 * two, and the editor's plane is a place somebody is choosing quickly from names they already
 * know. The defect is the collision; qualifying past it is scope this did not ask for.
 */

/**
 * The names carried by more than one calendar in this list.
 *
 * Matched exactly: `Work` and `work` are two readings a person can already tell apart, and
 * folding case would put a line under both to answer a question nobody was asking.
 */
export function repeatedNames(calendars: readonly { name: string }[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const calendar of calendars) {
    if (seen.has(calendar.name)) repeated.add(calendar.name);
    else seen.add(calendar.name);
  }
  return repeated;
}
