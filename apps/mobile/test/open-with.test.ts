/**
 * What Kairos does with a calendar file or a feed link the phone opens in it (#633): which screen
 * it lands on. Anything that is not a calendar passes through untouched, so the app's own links
 * and the dev client's still route as before.
 */
import { describe, expect, it } from 'vitest';
import { openedPath, openedFileName } from '../src/open-with';

describe('openedPath', () => {
  it('sends a webcal link to Subscribe, address and all', () => {
    expect(openedPath('webcal://example.com/holidays.ics')).toBe(
      '/settings/calendar?subscribe=' + encodeURIComponent('webcal://example.com/holidays.ics'),
    );
  });

  it('sends a file or a content URI to Import', () => {
    for (const uri of [
      'file:///private/var/mobile/Inbox/term.ics',
      'content://com.google.android.gm.sapi/0/message_attachment/1',
    ]) {
      expect(openedPath(uri)).toBe('/settings/calendar?import=' + encodeURIComponent(uri));
    }
  });

  it('leaves the app’s own links and the dev client’s alone', () => {
    for (const path of [
      'kairos://settings',
      'kairos://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081',
      '/availability/abc',
      'https://app.justkairos.com/availability/abc',
    ]) {
      expect(openedPath(path)).toBe(path);
    }
  });
});

describe('openedFileName', () => {
  it('is the last part of the path, decoded', () => {
    expect(openedFileName('file:///Inbox/term%20dates.ics')).toBe('term dates.ics');
  });

  it('falls back to a plain name where the path has none (a content URI)', () => {
    expect(openedFileName('content://com.google.android.gm.sapi/0/message_attachment/1')).toBe(
      'Calendar file.ics',
    );
  });
});
