// @vitest-environment jsdom
/**
 * Share-sheet capture (#721): text or a link shared to Kairos opens the new-event editor, filled
 * in, for Save to confirm. The first line is read as the sentence (FR-12); every later line and
 * every link goes into Notes, since the editor has no URL field (owner's `shape`, 2026-10-21).
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from 'expo-router';
import app from '../app.json';
import CalendarScreen from '../app/(app)/index';
import { openedPath } from '../src/open-with';
import { readShare, sharePath } from '../src/shared-event';
import { sharingState } from './expo-sharing';
import { resetNavigation } from './expo-router';
import { renderScreenReady } from './screen';

/** 11:00 on Thursday 10 September 2026 in Europe/Zagreb. */
const NOW = Date.parse('2026-09-10T09:00:00.000Z');
const DESKTOP = 1280;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  resetNavigation();
  sharingState.reset();
  vi.useRealTimers();
});

describe('readShare', () => {
  it('reads a line of text as the sentence', () => {
    expect(readShare([{ value: 'Dinner at Pod Gričem Friday 8pm', shareType: 'text' }])).toEqual({
      sentence: 'Dinner at Pod Gričem Friday 8pm',
      notes: '',
    });
  });

  it('puts every later line into Notes, as it was', () => {
    const text = 'Dinner at Pod Gričem Friday 8pm\n\nBring wine.\n  Table for six  ';

    expect(readShare([{ value: text, shareType: 'text' }])).toEqual({
      sentence: 'Dinner at Pod Gričem Friday 8pm',
      notes: 'Bring wine.\nTable for six',
    });
  });

  it('takes links out of the text and into Notes, once each', () => {
    const shared = readShare([
      { value: 'https://podgricem.hr/menu', shareType: 'url' },
      {
        value: 'Dinner Friday 8pm https://podgricem.hr/menu.\nSee https://maps.app/x',
        shareType: 'text',
      },
    ]);

    expect(shared).toEqual({
      sentence: 'Dinner Friday 8pm',
      notes: 'See\nhttps://podgricem.hr/menu\nhttps://maps.app/x',
    });
  });

  it('gives a link on its own no sentence', () => {
    expect(readShare([{ value: 'https://podgricem.hr', shareType: 'url' }])).toEqual({
      sentence: '',
      notes: 'https://podgricem.hr',
    });
  });

  it('reads nothing from an empty share or a file', () => {
    expect(readShare([])).toBeNull();
    expect(readShare([{ value: '  \n ', shareType: 'text' }])).toBeNull();
    expect(readShare([{ value: 'file:///photo.jpg', shareType: 'image' }])).toBeNull();
  });
});

describe('sharePath', () => {
  it('sends the share sheet’s address to the board', () => {
    expect(sharePath('kairos://expo-sharing')).toBe('/');
    expect(openedPath('kairos://expo-sharing')).toBe('/');
    expect(sharePath('kairos://new')).toBeNull();
  });
});

describe('a new event from the share sheet', () => {
  it('fills the editor from shared text, for Save to confirm', async () => {
    sharingState.payloads = [
      { value: 'Dinner at Kaffeine Monday 8pm\nBring wine.', shareType: 'text' },
      { value: 'https://kaffeine.hr', shareType: 'url' },
    ];
    act(() => router.replace(openedPath('kairos://expo-sharing')));

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(await screen.findByDisplayValue('Dinner')).toBeTruthy();
    // Monday 14 September, the next one, at 20:00, in the place it named.
    expect(screen.getByRole('button', { name: /^Day, .*14/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start time, 20:00' })).toBeTruthy();
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Kaffeine');
    expect(
      screen.getByRole('button', { name: /^Notes, Bring wine\.\shttps:\/\/kaffeine\.hr$/ }),
    ).toBeTruthy();
    // Taken once: the share is cleared as it opens.
    expect(sharingState.payloads).toEqual([]);
  });

  it('opens a link on its own with the title ready to type into', async () => {
    sharingState.payloads = [{ value: 'https://kaffeine.hr', shareType: 'url' }];

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    const title = await screen.findByRole('textbox', { name: 'Title' });
    expect(document.activeElement).toBe(title);
    expect(screen.getByRole('button', { name: 'Notes, https://kaffeine.hr' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start time, 09:00' })).toBeTruthy();
  });
});

describe('app.json', () => {
  it('makes Kairos a share target for text and links on both phones', () => {
    const [, options] = (app.expo.plugins as unknown[]).find(
      (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-sharing',
    ) as [string, Record<string, Record<string, unknown>>];

    expect(options.ios).toEqual({
      enabled: true,
      // The widgets' group: an extension and the app share what one writes through it.
      appGroupId: 'group.app.kairos.client',
      activationRule: { supportsText: true, supportsWebUrlWithMaxCount: 1 },
    });
    expect(options.android).toEqual({ enabled: true, singleShareMimeTypes: ['text/plain'] });
  });
});
