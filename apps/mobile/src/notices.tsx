/**
 * Saying that a write did not land, and offering to try it again (NFR-9).
 *
 * `writeEvents`, `writeSettings` and `writeAppearance` all used to catch their failure and
 * `console.warn` it, which on a phone is nowhere: with site data blocked or a device out of
 * space the event was on the board and not on the disk, and nothing said so. NFR-9 is explicit
 * that a storage or sync failure must be **visible and retryable, never silent**, and this is
 * where the visible half lives.
 *
 * **Split in two on purpose.** `NoticeProvider` holds state and draws nothing, and sits above
 * `AppearanceProvider` so the three stores that write can all reach it. `NoticeHost` draws the
 * strip and sits inside the shell, where a theme exists — a provider mounted above the
 * appearance choice has no palette to render with, so the part that reports and the part that
 * draws cannot be the same component.
 *
 * **It also holds the two things here that are not failures.** `say` states something that
 * *worked* — today, that a sign-in did (#95) — and `reportWins` states that a provider
 * overwrote this device's copy of an event (#210, NFR-9, SSD §6.6). Both live here rather than
 * on a screen because this file owns the slot above the tab bar: two hosts drawing into one slot
 * would stack a green sentence on a red one. Each is a field beside `pending` rather than a
 * sixth `NoticeSource`, because the sources are all "a write did not land" — one ordered list
 * and one red tone — and neither of these is that.
 *
 * **Three things, one slot, and the order is by cost.** A failure first: unsaved data is at risk
 * now. Then a provider win: already settled, but the reader cannot find out any other way. Then
 * `say`, which is about something they just did on purpose.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Notice } from '@kairos/ui';

/**
 * Which store failed to write. The key, so a second failure from the same store replaces its own
 * entry rather than stacking a duplicate of the same sentence.
 */
export type NoticeSource = 'sync' | 'events' | 'tasks' | 'connection' | 'settings' | 'appearance';

/**
 * What the user is told, per store, in their own terms rather than the exception's.
 *
 * Three sentences rather than one general one, because the three do not cost the same. A calendar
 * that did not save loses work; an appearance choice that did not save is one press to set again.
 * Telling someone their *calendar* is at risk when it was the night bench that failed would spend
 * the credibility the first sentence needs.
 */
const MESSAGE: Record<NoticeSource, string> = {
  sync: 'Some changes could not be synced to your account, and have been discarded.',
  events: 'Your calendar could not be saved to this device.',
  // Its own source rather than `events`', because each source keeps one retry (#467): a task's
  // retry would replace the calendar's, and the calendar's write would never be tried again.
  tasks: 'Your tasks could not be saved to this device.',
  // A connection the account keeps refusing (#117, `sync/refusal.ts`). Nothing is lost, and the
  // second sentence is there to say so; the first is the only sign it is not ordinary offline.
  connection:
    'This phone can’t sync with your account right now. Your changes are kept on this device.',
  settings: 'Your settings could not be saved to this device.',
  appearance: 'The appearance choice could not be saved to this device.',
};

/**
 * Which failure gets to speak when more than one is outstanding.
 *
 * The three local ones fail together far more often than separately — the cause is the device,
 * not the store — so the strip states the costliest of them and **Retry retries all of them**.
 * Stacking three strips over the tab bar to say one thing three times would bury the board they
 * are about.
 *
 * `sync` leads because it is the only one that is already final: the other three are a write
 * that has not landed *yet*, and a discarded upload is a write that never will. It is also the
 * only one with nothing to retry, so it is acknowledged rather than retried — see `NoticeHost`.
 *
 * `connection` comes after `events`: a refused connection loses nothing, while a calendar that did
 * not reach the device's own storage is at risk now.
 */
const ORDER: NoticeSource[] = ['sync', 'events', 'tasks', 'connection', 'settings', 'appearance'];

/** Re-runs the write that failed, against whatever the store holds **now**. */
type Retry = () => Promise<boolean>;

/**
 * Provider wins this device has not stated yet (#210, ADR-012, SSD §6.6's "mirrored, not owned").
 *
 * The facts, not the sentence: `provider-wins.ts` decides *whether* there is one to say and this
 * file decides what it says, the way `MESSAGE` owns the words for a failed write.
 */
export interface ProviderWin {
  /** How many are outstanding, the named one included. */
  count: number;
  /** The newest one's event title. `''` when that event has none — the sentence handles it. */
  title: string;
  /**
   * Mark them read, so the next read is silent. Carried on the win rather than exposed as a
   * separate store method because only the reporter knows where the watermark lives — the same
   * reason `report` takes its own `Retry`.
   */
  acknowledge: () => void;
}

/**
 * What the reader is told a provider overwrote.
 *
 * **Named when it is one, counted when it is several.** A title is what makes the sentence
 * checkable — the reader can go and look — and past one, the list would be longer than the strip
 * and the count is the thing that matters. An event may genuinely have no title (the editor
 * allows it, and so does `0001_init.sql`), and `“”` would read as a bug, so it is "an event".
 */
function winMessage({ count, title }: ProviderWin): string {
  if (count > 1) {
    return `Your changes to ${count} events were replaced by their providers’ versions.`;
  }
  if (title === '') return 'Your change to an event was replaced by the provider’s version.';
  return `Your change to “${title}” was replaced by the provider’s version.`;
}

export interface NoticeStore {
  /** The failures outstanding, in the order they were reported. Read by `NoticeHost`. */
  pending: NoticeSource[];
  /**
   * Report that a write did not land, with the way to try it again.
   *
   * The retry writes the store's current state rather than the payload that failed: between the
   * failure and the press the user may have deleted the very event that could not be saved, and
   * writing the stale array back would resurrect it.
   *
   * **Omitting the retry means there is genuinely nothing to try** — a `sync` upload the server
   * refused outright is gone, and offering a button that would be refused again is worse than
   * offering none. Such a notice is cleared by the reader acknowledging it, not by a success.
   */
  report: (source: NoticeSource, retry?: Retry) => void;
  /** Called by a write that succeeded, or by the reader acknowledging one that cannot be retried. */
  clear: (source: NoticeSource) => void;
  /** Try every outstanding write again. The strip's one action. */
  retryAll: () => void;
  /**
   * The provider wins outstanding, or `null` when there are none. Read by `NoticeHost`.
   *
   * Not a `NoticeSource`: nothing failed, there is nothing to retry, and the provider's copy is
   * already on the board — which is what SSD §6.6 says should happen.
   */
  won: ProviderWin | null;
  /**
   * State them, or clear the sentence with `null`.
   *
   * Called on every change to `sync_conflict`, so it compares before it sets: a read that found
   * the same wins as the last one must not redraw the shell.
   */
  reportWins: (win: ProviderWin | null) => void;
  /**
   * Something that worked, said once in the quiet configuration (#95). `null` when there is
   * nothing to say.
   *
   * Not a `NoticeSource`: those are all "a write did not land", they are ordered against each
   * other by what they cost, and they are drawn in `danger`. This is none of those things.
   */
  said: string | null;
  /**
   * State it. A second `say` replaces the first — the slot holds one sentence, and the newer one
   * is the one the reader just caused.
   */
  say: (message: string) => void;
  /**
   * Take it away: the reader dismissed it, or the thing it stated stopped being true (a sign-out
   * after a sign-in). **The caller measures the lifetime, because there is no clock here** — the
   * same reason `Notice` has no `dismissAfterMs`.
   */
  hush: () => void;
}

const NoticeContext = createContext<NoticeStore | null>(null);

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<NoticeSource[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [won, setWon] = useState<ProviderWin | null>(null);
  // The retries are a ref, not state: replacing one must not redraw anything, and the sentence
  // on screen does not depend on which closure will run when it is pressed.
  const retries = useRef(new Map<NoticeSource, Retry>());

  const report = useCallback((source: NoticeSource, retry?: Retry) => {
    // Deleting rather than leaving the old one is what keeps `retryAll` honest: a source that
    // reports itself unretryable must not still be carrying a closure from an earlier failure.
    if (retry === undefined) retries.current.delete(source);
    else retries.current.set(source, retry);
    setPending((current) => (current.includes(source) ? current : [...current, source]));
  }, []);

  const clear = useCallback((source: NoticeSource) => {
    retries.current.delete(source);
    setPending((current) =>
      current.includes(source) ? current.filter((other) => other !== source) : current,
    );
  }, []);

  /**
   * Try every outstanding write again, not only the one being named.
   *
   * They share a cause, so one press should answer all of them — and a strip that came back
   * naming a *different* store after a successful retry would read as the retry having failed.
   * Each write reports its own failure again on the way through, so a partial recovery leaves
   * exactly the ones still broken.
   */
  const retryAll = useCallback(() => {
    for (const [source, retry] of [...retries.current]) {
      void retry().then((ok) => {
        if (ok) clear(source);
      });
    }
  }, [clear]);

  const say = useCallback((message: string) => setSaid(message), []);
  const hush = useCallback(() => setSaid(null), []);

  /**
   * Keeps the same reading the same object.
   *
   * The caller re-reads the whole table on every change to it — including changes that are not
   * about a win at all — and hands over a freshly built record each time. Setting that
   * unconditionally would redraw the shell for a sentence that has not changed a character.
   * `acknowledge` is left out of the comparison on purpose: it is a fresh closure every read and
   * closes over nothing that varies.
   */
  const reportWins = useCallback((next: ProviderWin | null) => {
    setWon((current) => {
      if (current === null || next === null) return current === next ? current : next;
      return current.count === next.count && current.title === next.title ? current : next;
    });
  }, []);

  const store = useMemo<NoticeStore>(
    () => ({ pending, report, clear, retryAll, won, reportWins, said, say, hush }),
    [pending, report, clear, retryAll, won, reportWins, said, say, hush],
  );

  return <NoticeContext.Provider value={store}>{children}</NoticeContext.Provider>;
}

export function useNotices(): NoticeStore {
  const store = useContext(NoticeContext);
  if (store === null) throw new Error('useNotices must be used inside a NoticeProvider');
  return store;
}

/**
 * The strip itself, drawn above the tab bar so it is stated wherever the user happens to be.
 *
 * It does not dismiss on a tap elsewhere and it has no timer: unsaved data does not stop being
 * unsaved because the user looked at something else, which is exactly the toast behaviour NFR-9
 * rules out. It goes away when a retry succeeds, and not before.
 *
 * One slot, and a failure always has it. The two quiet sentences — a provider win (#210) and
 * what `say` puts there (#95) — are drawn only when nothing has failed. Neither is lost
 * meanwhile, and both are still there when the failure clears.
 */
export function NoticeHost() {
  const { pending, clear, retryAll, won, reportWins, said, hush } = useNotices();
  const showing = ORDER.find((source) => pending.includes(source));

  // A failure always wins the slot. Something that worked can wait — a calendar that did not
  // reach the disk cannot — and the quiet sentences are still there when the failure clears.
  if (showing === undefined) {
    // A provider win before `say`: the reader caused the thing `say` is about and already knows
    // it happened, while a win happened to their calendar while they were not looking. It is
    // also the only one of the two that is about data.
    if (won !== null) {
      // Nothing to retry — the provider's version *is* the event now, and re-sending the local
      // one would be a new edit rather than a repair. Dismissing is what marks it read, so the
      // watermark moves for the same press that takes the sentence away.
      const read = () => {
        won.acknowledge();
        reportWins(null);
      };
      return <Notice message={winMessage(won)} action={{ label: 'Dismiss', onPress: read }} />;
    }
    if (said === null) return null;
    // `Dismiss`, because a sentence about something that already worked has nothing else to
    // offer, and because the reader is the only one who knows when they have read it.
    return <Notice message={said} action={{ label: 'Dismiss', onPress: hush }} />;
  }

  // A discarded upload cannot be retried — the server refused the row, and it will refuse it
  // again — so the one action it can offer is the reader saying they have read it. A refused
  // connection is the same: PowerSync is already retrying, and a button that repeats it would do
  // nothing. Every other source is a write that may well land on the next press.
  const action =
    showing === 'sync' || showing === 'connection'
      ? { label: 'Dismiss', onPress: () => clear(showing) }
      : { label: 'Retry', onPress: retryAll };

  return <Notice message={MESSAGE[showing]} tone="failure" action={action} />;
}
