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
 * **It also holds the one thing here that is not a failure** (#95). `say` states something that
 * *worked* — today, that a sign-in did — in the quiet configuration, and it lives here rather
 * than on a screen because it owns the slot above the tab bar: two hosts drawing into one slot
 * would stack a green sentence on a red one. A failure always wins that slot, which is why it is
 * a field beside `pending` and not a sixth `NoticeSource`: making it a source would have put "a
 * write did not land" and "you are signed in" in one ordered list and one red tone.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Notice } from '@kairos/ui';

/**
 * Which store failed to write. The key, so a second failure from the same store replaces its own
 * entry rather than stacking a duplicate of the same sentence.
 */
export type NoticeSource = 'sync' | 'events' | 'connection' | 'settings' | 'appearance';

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
const ORDER: NoticeSource[] = ['sync', 'events', 'connection', 'settings', 'appearance'];

/** Re-runs the write that failed, against whatever the store holds **now**. */
type Retry = () => Promise<boolean>;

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

  const store = useMemo<NoticeStore>(
    () => ({ pending, report, clear, retryAll, said, say, hush }),
    [pending, report, clear, retryAll, said, say, hush],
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
 * One slot, and a failure always has it. The quiet sentence `say` puts there (#95) is drawn only
 * when nothing has failed — it is not lost meanwhile, and it is still there when the failure
 * clears.
 */
export function NoticeHost() {
  const { pending, clear, retryAll, said, hush } = useNotices();
  const showing = ORDER.find((source) => pending.includes(source));

  // A failure always wins the slot. Something that worked can wait — a calendar that did not
  // reach the disk cannot — and the quiet sentence is still there when the failure clears.
  if (showing === undefined) {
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
