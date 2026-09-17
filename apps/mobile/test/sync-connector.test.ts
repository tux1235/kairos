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
