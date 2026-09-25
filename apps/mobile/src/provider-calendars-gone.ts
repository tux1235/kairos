/**
 * A calendar removed at its provider, and the sentence that says so (#275, FR-2, NFR-9).
 *
 * **The server removes it; this only says why.** Once a provider stops listing a calendar —
 * deleted there, or unsubscribed — the next sync deletes Kairos's copy and its events with it
 * (#235, the owner's decision of 2026-09-24). The phone learns of it as rows PowerSync takes
 * away, and a calendar that silently stops drawing looks like Kairos lost it.
 *
 * **A disconnect removes calendars too, on purpose, and is not said.** The server marks the
 * connection revoked before it deletes anything (#212), so a list read *after* the calendars
 * went names it revoked — whichever phone the disconnect came from. Only an account that is
 * still `active` in that read lost a calendar at the provider.
 */
import { PROVIDER_NAME } from '@kairos/ui';
import type { AccountConnection } from './connections';

export interface MirroredCalendar {
  id: string;
  name: string;
  connectionId: string;
}

/** The calendars in `before` but not `after` whose account is still connected in `connections`. */
export function removedAtProvider(
  before: readonly MirroredCalendar[],
  after: readonly MirroredCalendar[],
  connections: readonly AccountConnection[],
): MirroredCalendar[] {
  const kept = new Set(after.map((it) => it.id));
  const active = new Set(connections.filter((it) => it.status === 'active').map((it) => it.id));
  return before.filter((it) => !kept.has(it.id) && active.has(it.connectionId));
}

/** One sentence per account, stated rather than alarmed: nothing is wrong, and nothing is to do. */
export function removedAtProviderNotice(
  removed: readonly MirroredCalendar[],
  connections: readonly AccountConnection[],
): string {
  const byAccount = new Map<string, string[]>();
  for (const calendar of removed) {
    byAccount.set(calendar.connectionId, [
      ...(byAccount.get(calendar.connectionId) ?? []),
      calendar.name,
    ]);
  }
  return [...byAccount]
    .map(([connectionId, names]) => {
      const provider = connections.find((it) => it.id === connectionId)?.provider ?? 'google';
      const one = names.length === 1;
      return (
        `${listed(names)} ${one ? 'is' : 'are'} no longer in your ${PROVIDER_NAME[provider]} ` +
        `account, so Kairos removed ${one ? 'it and its' : 'them and their'} events.`
      );
    })
    .join(' ');
}

function listed(names: readonly string[]): string {
  return names.length === 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
