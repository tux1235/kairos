/**
 * What the connector hands Supabase for a queued write (ADR-008).
 *
 * PowerSync holds a Postgres array as JSON text on the device, so `event.alerts` sits in the queue
 * as `"[15,60]"`. PostgREST reads a JSON string for an `integer[]` column as an array literal and
 * refuses that spelling, and the refusal is not one the connector discards (`22P02`, class `22`),
 * so the queue would stall behind it. What reaches Supabase has to be the array itself.
 */
import { describe, expect, it, vi } from 'vitest';
import { UpdateType } from '@powersync/react-native';
import type { AbstractPowerSyncDatabase, CrudEntry } from '@powersync/react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createConnector } from '../src/sync/connector';

/** Upload one queued write through a fake project, and return what each call was given. */
async function upload(entry: Partial<CrudEntry>): Promise<{ upserted: unknown; updated: unknown }> {
  const sent: { upserted: unknown; updated: unknown } = { upserted: undefined, updated: undefined };
  const supabase = {
    from: () => ({
      upsert: async (values: unknown) => {
        sent.upserted = values;
        return { error: null };
      },
      update: (values: unknown) => {
        sent.updated = values;
        return { eq: async () => ({ error: null }) };
      },
    }),
  } as unknown as SupabaseClient;
  const database = {
    getNextCrudTransaction: async () => ({ crud: [entry], complete: vi.fn() }),
  } as unknown as AbstractPowerSyncDatabase;

  await createConnector({ supabase, onWriteDiscarded: vi.fn() }).uploadData(database);
  return sent;
}

describe('uploading reminders', () => {
  it('sends a new event’s alerts as an array, not the JSON text the device holds', async () => {
    const { upserted } = await upload({
      op: UpdateType.PUT,
      table: 'event',
      id: 'e1',
      opData: { title: 'Dentist', alerts: '[15,60]', alarm: 1 },
    });

    expect(upserted).toEqual({ id: 'e1', title: 'Dentist', alerts: [15, 60], alarm: 1 });
  });

  it('does the same for an edit', async () => {
    const { updated } = await upload({
      op: UpdateType.PATCH,
      table: 'event',
      id: 'e1',
      opData: { alerts: '[]' },
    });

    expect(updated).toEqual({ alerts: [] });
  });

  it("sends an event's tags as an array too, for the same reason (ADR-010, 0006)", async () => {
    // `tags` is `text[]`, so it sits in the queue as JSON text exactly as `alerts` does, and a
    // Postgres array literal is braces rather than brackets — sent as it is, it is malformed.
    // `colour` is ordinary text and goes up untouched beside it.
    const { upserted } = await upload({
      op: UpdateType.PUT,
      table: 'event',
      id: 'e1',
      opData: { title: 'Revision', colour: '#16A34A', tags: '["Exam","Maths"]' },
    });

    expect(upserted).toEqual({
      id: 'e1',
      title: 'Revision',
      colour: '#16A34A',
      tags: ['Exam', 'Maths'],
    });
  });

  it('sends an occurrence’s change as an object, not the JSON text the device holds', async () => {
    // Sent as a string, `jsonb` would store a JSON string, and `0005`'s check that the payload is
    // an object would refuse it — a 23514 the connector discards, losing the change.
    const { upserted } = await upload({
      op: UpdateType.PUT,
      table: 'event_exception',
      id: 'x1',
      opData: { event_id: 'e1', override_payload: '{"title":"Moved"}', cancelled: 0 },
    });

    expect(upserted).toEqual({
      id: 'x1',
      event_id: 'e1',
      override_payload: { title: 'Moved' },
      cancelled: 0,
    });
  });

  it('sends a cleared change as null', async () => {
    const { updated } = await upload({
      op: UpdateType.PATCH,
      table: 'event_exception',
      id: 'x1',
      opData: { cancelled: 1, override_payload: null },
    });

    expect(updated).toEqual({ cancelled: 1, override_payload: null });
  });

  it('leaves an edit that does not touch the reminders as it is', async () => {
    const { updated } = await upload({
      op: UpdateType.PATCH,
      table: 'event',
      id: 'e1',
      opData: { title: 'Dentist' },
    });

    expect(updated).toEqual({ title: 'Dentist' });
  });
});
