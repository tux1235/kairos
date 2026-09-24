/**
 * One occurrence of a series, as ADR-008 decision 3 stores it: only the fields that differ from
 * the series. Shared by Google sync (#205) and ICS import (#223), which each say which fields
 * their source can carry per occurrence — a field the source never carries must not be compared,
 * or every occurrence would "differ" from a series that has, say, alerts.
 */
import type { EventInput, EventOverride } from '@kairos/db';

type OccurrenceFields = Omit<EventInput, 'calendar_id' | 'rrule' | 'colour' | 'tags'>;

export type OverrideField = Exclude<keyof EventOverride, 'start_utc' | 'end_utc'>;

/** `null` when the occurrence differs from its series in none of `fields` and not in time — there
 * is nothing to store, and an empty override breaks 0005's check. A moved start or a changed
 * length carries both `start_utc` and `end_utc`. */
export function overrideFor(
  series: Pick<EventInput, 'start_utc' | 'end_utc'> & Partial<OccurrenceFields>,
  occurrence: OccurrenceFields,
  recurrenceId: string,
  fields: readonly OverrideField[],
): EventOverride | null {
  const override: EventOverride = {};
  for (const field of fields) {
    if (JSON.stringify(occurrence[field]) !== JSON.stringify(series[field])) {
      Object.assign(override, { [field]: occurrence[field] });
    }
  }
  const startMs = Date.parse(occurrence.start_utc);
  const seriesDurationMs = Date.parse(series.end_utc) - Date.parse(series.start_utc);
  if (
    startMs !== Date.parse(recurrenceId) ||
    Date.parse(occurrence.end_utc) - startMs !== seriesDurationMs
  ) {
    override.start_utc = occurrence.start_utc;
    override.end_utc = occurrence.end_utc;
  }
  return Object.keys(override).length === 0 ? null : override;
}
