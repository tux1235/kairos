// @vitest-environment jsdom
/**
 * "Add an event in Kairos" (#720), as the board receives it: Siri's App Shortcut and Android's
 * launcher shortcut open `kairos://new`, Siri's with the sentence it heard, and the board opens
 * the new-event editor, filled in from that sentence, for Save to confirm.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from 'expo-router';
import CalendarScreen from '../app/(app)/index';
import { newEventPath } from '../src/new-event-link';
import { openedPath } from '../src/open-with';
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
  vi.useRealTimers();
});

/** The phone opens Kairos on the link: the router lands on its rewritten address. */
function open(link: string) {
  act(() => router.replace(openedPath(link)));
}

describe('newEventPath', () => {
  it('opens the board on a new event, with the sentence when there is one', () => {
    expect(newEventPath('kairos://new')).toBe('/?new=1');
    expect(newEventPath('kairos://new?text=coffee%20with%20Ana%20monday%203pm')).toBe(
      '/?new=1&text=coffee%20with%20Ana%20monday%203pm',
    );
    expect(newEventPath('/new?text=lunch')).toBe('/?new=1&text=lunch');
  });

  it('opens a plain new event for an empty sentence', () => {
    expect(newEventPath('kairos://new?text=')).toBe('/?new=1');
    expect(newEventPath('kairos://new?text=%20%20')).toBe('/?new=1');
  });

  it('leaves every other address alone', () => {
    expect(newEventPath('kairos://newsletter')).toBeNull();
    expect(newEventPath('kairos://widget')).toBeNull();
    expect(newEventPath('/schedule/new')).toBeNull();
  });
});

describe('a new event from a link', () => {
  it('fills the editor from the sentence, for Save to confirm', async () => {
    open('kairos://new?text=coffee%20with%20Ana%20monday%203pm%20at%20Kaffeine');

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(await screen.findByDisplayValue('coffee with Ana')).toBeTruthy();
    // Monday 14 September, the next one, at 15:00, in the place it named.
    expect(screen.getByRole('button', { name: /^Day, .*14/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start time, 15:00' })).toBeTruthy();
    expect((screen.getByLabelText('Location') as HTMLInputElement).value).toBe('Kaffeine');
    expect(router.setParams).toHaveBeenCalledWith({ new: undefined, text: undefined });
  });

  it('keeps a sentence it can’t read as the title, at the usual time', async () => {
    open('kairos://new?text=call%20the%20plumber');

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    expect(await screen.findByDisplayValue('call the plumber')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start time, 09:00' })).toBeTruthy();
  });

  it('opens a plain new event with the title ready to type into', async () => {
    open('kairos://new');

    await renderScreenReady(<CalendarScreen />, DESKTOP);

    const title = await screen.findByRole('textbox', { name: 'Title' });
    expect(document.activeElement).toBe(title);
  });
});
