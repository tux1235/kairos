/**
 * "Add an event in Kairos" (#720): the one link Siri's App Shortcut and Android's launcher
 * shortcut both open.
 *
 * `kairos://new?text=<sentence>` from Siri, which heard a sentence; plain `kairos://new` from the
 * launcher, where the person types or dictates it. Either way the board opens the new-event
 * editor, and **Save is the confirmation**: iOS can't run the parser with Kairos closed, and a
 * misheard sentence shouldn't land in the calendar (owner's `shape`, 2026-10-21).
 *
 * The sentence is read the way the editor's Title reads one (FR-12), with the same parser and
 * the same rule: a sentence without a day and a time it can read changes nothing but the title.
 */
import { parseEventText } from '@kairos/core';
import { applyParsedText, sentenceLocale } from '@kairos/ui';
import type { EventDraft, WeekStart } from '@kairos/ui';

/**
 * The board's address for a new-event link (`open-with.ts` hands every incoming address here),
 * whole or as the path the router reads off it. `null` for anything else.
 */
export function newEventPath(path: string): string | null {
  const match = /^(?:kairos:\/\/|\/)?new\/?(\?.*)?$/.exec(path);
  if (match === null) return null;
  const text = new URLSearchParams(match[1] ?? '').get('text')?.trim() ?? '';
  return text === '' ? '/?new=1' : `/?new=1&text=${encodeURIComponent(text)}`;
}

export interface SentenceOptions {
  now: number;
  timeZone: string;
  weekStartsOn: WeekStart;
  locale?: string;
}

/** The new draft with the sentence read into it: its title, and its day, times and place. */
export function draftFromSentence(
  draft: EventDraft,
  text: string,
  { now, timeZone, weekStartsOn, locale }: SentenceOptions,
): EventDraft {
  const titled = { ...draft, title: text };
  const parsed = parseEventText(text, { now, timeZone, weekStartsOn, ...sentenceLocale(locale) });
  return applyParsedText(titled, parsed);
}
