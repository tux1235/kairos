import { describe, expect, it } from 'vitest';
import type { SharedBusyEvent } from '@kairos/db';
import { sharedBusy } from '../src/shared-free-busy.js';

// #458: a sharer's events' times, turned into busy intervals over a job's horizon.
const range = {
  rangeStart: Date.parse('2026-10-12T00:00:00Z'),
  rangeEnd: Date.parse('2026-10-17T00:00:00Z'),
};
const at = (iso: string) => Date.parse(iso);

function event(fields: Partial<SharedBusyEvent>): SharedBusyEvent {
  return {
    start_utc: '2026-10-13T08:00:00Z',
    end_utc: '2026-10-13T09:00:00Z',
    tz: 'Europe/Zagreb',
    all_day: false,
    busy_status: 'busy',
    rrule: null,
    exceptions: [],
    ...fields,
  };
}

describe('sharedBusy (#458)', () => {
  it('blocks a busy event, not a free or tentative one, clipped to the horizon', () => {
    expect(
      sharedBusy(
        [
          event({}),
          event({
            start_utc: '2026-10-14T08:00:00Z',
            end_utc: '2026-10-14T09:00:00Z',
            busy_status: 'free',
          }),
          event({
            start_utc: '2026-10-15T08:00:00Z',
            end_utc: '2026-10-15T09:00:00Z',
            busy_status: 'tentative',
          }),
          event({ start_utc: '2026-10-16T23:00:00Z', end_utc: '2026-10-17T02:00:00Z' }),
        ],
        range,
      ),
    ).toEqual([
      { startMs: at('2026-10-13T08:00:00Z'), endMs: at('2026-10-13T09:00:00Z') },
      { startMs: at('2026-10-16T23:00:00Z'), endMs: at('2026-10-17T00:00:00Z') },
    ]);
  });

  it('expands a series in its zone, and applies its cancelled and moved occurrences', () => {
    // Daily at 09:00 Zagreb (07:00Z in summer time), from long before the horizon.
    const daily = event({
      start_utc: '2026-09-01T07:00:00Z',
      end_utc: '2026-09-01T07:30:00Z',
      rrule: 'FREQ=DAILY',
      exceptions: [
        {
          recurrence_id: '2026-10-13T07:00:00Z',
          cancelled: true,
          start_utc: null,
          end_utc: null,
          all_day: null,
          busy_status: null,
        },
        {
          recurrence_id: '2026-10-14T07:00:00Z',
          cancelled: false,
          start_utc: '2026-10-14T12:00:00Z',
          end_utc: '2026-10-14T13:00:00Z',
          all_day: null,
          busy_status: null,
        },
        {
          recurrence_id: '2026-10-15T07:00:00Z',
          cancelled: false,
          start_utc: null,
          end_utc: null,
          all_day: null,
          busy_status: 'free',
        },
      ],
    });
    expect(sharedBusy([daily], range)).toEqual([
      { startMs: at('2026-10-12T07:00:00Z'), endMs: at('2026-10-12T07:30:00Z') },
      { startMs: at('2026-10-14T12:00:00Z'), endMs: at('2026-10-14T13:00:00Z') },
      { startMs: at('2026-10-16T07:00:00Z'), endMs: at('2026-10-16T07:30:00Z') },
    ]);
  });

  it('keeps a series on its wall clock across a DST change', () => {
    // Weekly Monday 09:00 Zagreb: 07:00Z in October, 08:00Z after the clocks go back on 25 Oct.
    const weekly = event({
      start_utc: '2026-10-19T07:00:00Z',
      end_utc: '2026-10-19T08:00:00Z',
      rrule: 'FREQ=WEEKLY',
    });
    const late = { rangeStart: at('2026-10-19T00:00:00Z'), rangeEnd: at('2026-10-27T00:00:00Z') };
    expect(sharedBusy([weekly], late)).toEqual([
      { startMs: at('2026-10-19T07:00:00Z'), endMs: at('2026-10-19T08:00:00Z') },
      { startMs: at('2026-10-26T08:00:00Z'), endMs: at('2026-10-26T09:00:00Z') },
    ]);
  });

  it('counts a rule core refuses as the one event it was stored as', () => {
    const odd = event({ rrule: 'NOT A RULE' });
    expect(sharedBusy([odd], range)).toEqual([
      { startMs: at('2026-10-13T08:00:00Z'), endMs: at('2026-10-13T09:00:00Z') },
    ]);
  });

  it('blocks a busy all-day event as its whole local day', () => {
    const day = event({
      start_utc: '2026-10-13T22:00:00Z',
      end_utc: '2026-10-14T22:00:00Z',
      all_day: true,
    });
    expect(sharedBusy([day], range)).toEqual([
      { startMs: at('2026-10-13T22:00:00Z'), endMs: at('2026-10-14T22:00:00Z') },
    ]);
  });
});
