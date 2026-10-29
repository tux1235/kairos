// @vitest-environment jsdom
/**
 * The editor's time figures and Text Size (#815).
 *
 * `react-native-web` drops `maxFontSizeMultiplier`, so the cap can't be read off the DOM. `Text`
 * is wrapped instead, to see what each figure is handed.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as TextModule from '../src/components/Text';
import type { TextProps } from '../src/components/Text';

const handed = new Map<string, { maxScale?: number; fits?: boolean }>();

vi.mock('../src/components/Text', async (load) => {
  const real = await load<typeof TextModule>();
  return {
    ...real,
    Text: (props: TextProps) => {
      if (typeof props.children === 'string')
        handed.set(props.children, { maxScale: props.maxScale, fits: props.adjustsFontSizeToFit });
      return real.Text(props);
    },
  };
});

const { ThemeProvider } = await import('../src/theme');
const { EventEditor } = await import('../src/calendar/EventEditor');
const { draftAtSlot } = await import('../src/calendar/event-draft');

afterEach(() => {
  cleanup();
  handed.clear();
});

describe('EventEditor at a large Text Size', () => {
  it('stops the Starts and Ends figures growing at 1.4x, and sets them smaller when their room is less (#815)', () => {
    // 10 September 2026, 15:00 in Zagreb, a half-hour slot.
    const draft = draftAtSlot(Date.UTC(2026, 8, 9, 22), 15 * 60, '#3B82F6');
    render(
      <ThemeProvider initial="light" systemScheme="light">
        <EventEditor
          draft={draft}
          onChange={vi.fn()}
          onSave={vi.fn()}
          onDismiss={vi.fn()}
          timeZone="Europe/Zagreb"
          locale="en-GB"
        />
      </ThemeProvider>,
    );

    expect(handed.get('15:00')).toEqual({ maxScale: 1.4, fits: true });
    expect(handed.get('15:30')).toEqual({ maxScale: 1.4, fits: true });
    // What they are follows Text Size in full: only the figures are furniture.
    expect(handed.get('Starts')?.maxScale).toBeUndefined();
    expect(handed.get('Ends')?.maxScale).toBeUndefined();
  });
});
