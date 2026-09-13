/**
 * What the Settings screen's Data source row says (FR-1, NFR-2).
 *
 * **A reading and a caption, the shape the Notifications row already has.** The row's value
 * column shares a 390dp line with a tracked-caps label, so the reading is the one fact — where the
 * board's calendar is right now — and anything longer goes on the caption under it, which is only
 * there when the state has a consequence worth knowing. The four states and their words are the
 * owner's, approved 2026-09-13.
 *
 * Kept out of `settings.tsx` so the phone's states can be tested: the screen's suite renders the
 * web target, whose calendar is only ever the browser's own.
 */
import type { DataSource } from './calendar-store';

export interface DataSourceReading {
  value: string;
  /** Muted while the reading is a state being waited out rather than a settled fact. */
  muted: boolean;
  /** The caption under the row, or `''` for none. */
  note: string;
}

export function dataSourceReading(source: DataSource, platform: string): DataSourceReading {
  switch (source) {
    case 'synced':
      return { value: 'Synced with your account', muted: false, note: '' };
    case 'waiting':
      // Not an error: offline is an ordinary state for a calendar that works offline (NFR-2), so
      // the caption says nothing is lost rather than that something failed.
      return {
        value: 'Waiting to sync',
        muted: true,
        note: 'Changes are saved on this device and sync when the connection returns.',
      };
    case 'held':
      // Signed out, still showing an account's calendar (#106). The caption is the one thing a
      // person handing the phone on needs: what the next sign-in does to it (#111).
      return {
        value: 'This device',
        muted: false,
        note: 'Showing the last account’s calendar. Signing in with a different account replaces it.',
      };
    case 'device':
      return {
        value: platform === 'web' ? 'This browser only' : 'This device only',
        muted: false,
        note: '',
      };
  }
}
