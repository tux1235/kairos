/**
 * Share-sheet capture (#721, FR-11): text or a link shared to Kairos from another app opens the
 * new-event editor, filled in, and **Save is the confirmation**, as with Siri's (#720).
 *
 * The owner's `shape` (2026-10-21):
 * - The first line is read as the sentence (FR-12): title, day, time, place and length where
 *   they parse. Every later line goes into Notes, as it was.
 * - Links go into Notes too, one a line. The editor has no URL field, and `event.url` is the
 *   server's and the provider's to write (`sync/event-store.ts`).
 * - A link on its own has no sentence, so the editor opens with the Title focused.
 *
 * expo-sharing receives the share: an extension on iOS and a `SEND` intent filter on Android,
 * both opening `kairos://expo-sharing` with the payloads kept for the app to take
 * (`incoming-share.ts`).
 */
import type { SharePayload } from 'expo-sharing';

export interface SharedEvent {
  /** The line to read as the event; empty when only links were shared. */
  sentence: string;
  notes: string;
}

/** A link in text, without the punctuation that closes the sentence it sits in. */
const LINK = /\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/gi;
/** The same link as the text loses it, with that punctuation. */
const LINK_AS_WRITTEN = /\bhttps?:\/\/[^\s<>"]+/gi;

/** What a share makes of a new event, or `null` when it holds no text or link. */
export function readShare(payloads: readonly SharePayload[]): SharedEvent | null {
  const lines: string[] = [];
  const links: string[] = [];
  const addLink = (link: string) => {
    if (link !== '' && !links.includes(link)) links.push(link);
  };

  for (const { value, shareType } of payloads) {
    if (shareType === 'url') addLink(value.trim());
    if (shareType !== 'text') continue;
    for (const link of value.match(LINK) ?? []) addLink(link);
    for (const line of value.replace(LINK_AS_WRITTEN, ' ').split(/\r?\n/)) {
      const kept = line.replace(/\s+/g, ' ').trim();
      if (kept !== '') lines.push(kept);
    }
  }

  if (lines.length === 0 && links.length === 0) return null;
  return { sentence: lines[0] ?? '', notes: [...lines.slice(1), ...links].join('\n') };
}

/**
 * The board, for the address the share sheet opens Kairos with (`open-with.ts` hands every
 * incoming address here). The board takes the share itself. `null` for anything else.
 */
export function sharePath(path: string): string | null {
  return /^(?:kairos:\/\/|\/)?expo-sharing\/?$/.test(path) ? '/' : null;
}
