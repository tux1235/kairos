// @vitest-environment jsdom
/**
 * The view switcher (FR-4).
 *
 * It is a plane rather than a segmented control because six named views do not fit a control row
 * at 390dp, and the whole point of the trade is that nothing gets demoted to get there. So what
 * is asserted first is coverage: all six are on it, none behind anything. Then the two things
 * that make it a switcher rather than a menu — it says which view is live, by shape and not by
 * tint alone — and the one property that is a view's rather than the board's, which is where
 * month density lives.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { CALENDAR_VIEWS, ViewPicker } from '../src/calendar/ViewPicker';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    value: 'week' as const,
    onChange: vi.fn(),
    density: 'compact' as const,
    onDensityChange: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  const result = renderBoard(<ViewPicker {...props} />);
  return { ...props, ...result };
}

describe('what it offers', () => {
  it('carries all six views FR-4 names, none of them behind anything', () => {
    open();

    for (const name of ['Day', '3-day', 'Week', 'Month', 'Agenda', 'Year']) {
      expect(screen.getByText(name)).toBeTruthy();
    }
  });

  it('names them in one place, so the board and the plane cannot disagree', () => {
    open();

    for (const option of CALENDAR_VIEWS) {
      expect(screen.getByText(option.label)).toBeTruthy();
    }
  });

  it('carries them as words — a destination is never a glyph', () => {
    open();

    expect(screen.getByText('Day').textContent).toBe('Day');
  });

  it('draws nothing at all when it is closed', () => {
    open({ visible: false });

    expect(screen.queryByText('Day')).toBeNull();
  });
});

describe('which view is live', () => {
  it('says so with the cord, not with tint alone (NFR-6)', () => {
    open({ value: 'agenda' });

    // The plane is a modal, so it is rendered outside the container the test mounted.
    expect(document.querySelectorAll('[data-testid="view-cord"]')).toHaveLength(1);
  });

  it('says so a second time to a screen reader', () => {
    open({ value: 'agenda' });

    const live = screen.getByText('Agenda').closest('[role="button"]');
    expect(live?.getAttribute('aria-selected')).toBe('true');
  });

  it('hands the chosen view back when a row is pressed', () => {
    const { onChange } = open();

    fireEvent.click(screen.getByText('Year'));
    expect(onChange).toHaveBeenCalledWith('year');
  });

  it('leaves by the scrim without choosing anything', () => {
    const { onDismiss, onChange } = open();

    // The way out is the sheet's own: the scrim, which carries the accessible name `Close`.
    // There is no footer here, for the reason `EventPicker` has none — a picker is left by
    // choosing or by tapping away, and a third control would be a third way to say nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('month density', () => {
  it('is offered under Month when Month is the live view (FR-4)', () => {
    open({ value: 'month' });

    expect(screen.getByText('Density')).toBeTruthy();
    expect(screen.getByText('Compact')).toBeTruthy();
    expect(screen.getByText('Full')).toBeTruthy();
  });

  it('is not offered under any other view, because it is not a property of one', () => {
    open({ value: 'week' });

    expect(screen.queryByText('Density')).toBeNull();
  });

  it('says what the two modes do, in the words of the complaint they answer', () => {
    open({ value: 'month' });

    expect(
      screen.getByText(
        'Full shows every event and scrolls. Compact keeps the month on one screen.',
      ),
    ).toBeTruthy();
  });

  it('hands the chosen density back', () => {
    const { onDensityChange } = open({ value: 'month' });

    fireEvent.click(screen.getByText('Full'));
    expect(onDensityChange).toHaveBeenCalledWith('full');
  });

  it('shows which density is live', () => {
    open({ value: 'month', density: 'full' });

    const live = screen.getByText('Full').closest('[role="tab"]');
    expect(live?.getAttribute('aria-selected')).toBe('true');
  });
});
