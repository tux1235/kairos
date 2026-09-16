import { describe, expect, it } from 'vitest';
import { groupByUid } from '../src/index.js';
import type { IdentifiableEvent } from '../src/index.js';

function event(id: string, uid: string | null): IdentifiableEvent {
  return { id, uid };
}

describe('groupByUid (ADR-009)', () => {
  it('is empty for no events', () => {
    expect(groupByUid([])).toEqual([]);
  });

  it('puts a single event in its own group', () => {
    const a = event('a', 'uid-1');
    expect(groupByUid([a])).toEqual([[a]]);
  });

  it('groups two events sharing a uid — the same meeting from two sources', () => {
    const a = event('a', 'uid-1');
    const b = event('b', 'uid-1');
    expect(groupByUid([a, b])).toEqual([[a, b]]);
  });

  it('keeps events with different uids in separate groups', () => {
    const a = event('a', 'uid-1');
    const b = event('b', 'uid-2');
    expect(groupByUid([a, b])).toEqual([[a], [b]]);
  });

  it('groups exactly the events sharing a uid out of a larger mixed set', () => {
    const a = event('a', 'uid-1');
    const b = event('b', 'uid-2');
    const c = event('c', 'uid-1');
    expect(groupByUid([a, b, c])).toEqual([[a, c], [b]]);
  });

  it('never merges two null-uid events — no identity means no dedup', () => {
    const a = event('a', null);
    const b = event('b', null);
    expect(groupByUid([a, b])).toEqual([[a], [b]]);
  });

  it('a null-uid event never joins a uid group, even one that matches nothing else', () => {
    const a = event('a', null);
    const b = event('b', 'uid-1');
    expect(groupByUid([a, b])).toEqual([[a], [b]]);
  });

  it('orders groups by each uid (or null instance) first occurrence, deterministic regardless of input order', () => {
    const a = event('a', 'uid-2');
    const b = event('b', 'uid-1');
    const c = event('c', 'uid-2');
    const d = event('d', null);
    expect(groupByUid([a, b, c, d])).toEqual([[a, c], [b], [d]]);
  });

  it('preserves each group member in input order', () => {
    const first = event('first', 'uid-1');
    const other = event('other', 'uid-2');
    const second = event('second', 'uid-1');
    expect(groupByUid([first, other, second])).toEqual([
      [first, second],
      [other],
    ]);
  });

  it('does not mutate the input array', () => {
    const events = [event('a', 'uid-1'), event('b', 'uid-1')];
    const snapshot = [...events];
    groupByUid(events);
    expect(events).toEqual(snapshot);
  });
});
