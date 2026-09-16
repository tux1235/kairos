// @vitest-environment jsdom
/**
 * Choosing a calendar's colour (FR-13): one of the palette, applied the moment it is pressed.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { CalendarColourSheet } from '../src/calendar/CalendarColourSheet';
import { calendarColours } from '../src/tokens';

afterEach(cleanup);

function sheet(colour: string) {
  const onChange = vi.fn();
  const onDismiss = vi.fn();
  renderBoard(
    <CalendarColourSheet
      calendar={{ name: 'Personal', colour }}
      onChange={onChange}
      onDismiss={onDismiss}
    />,
  );
  return { onChange, onDismiss };
}

function swatches(): HTMLElement[] {
  return within(screen.getByRole('radiogroup', { name: 'Colour' })).getAllByRole('radio');
}

describe('CalendarColourSheet', () => {
  it('shows nothing while no calendar is being coloured', () => {
    renderBoard(<CalendarColourSheet calendar={null} onChange={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('offers the palette by name, with the calendar’s own colour chosen', () => {
    sheet('#3B82F6');

    expect(swatches().map((it) => it.getAttribute('aria-label'))).toEqual(
      calendarColours.map((it) => it.name),
    );
    expect(screen.getByRole('radio', { name: 'Blue' }).getAttribute('aria-checked')).toBe('true');
    // Named in words as well as ringed, so the choice is never the colour alone (NFR-6).
    expect(screen.getByText('Personal · Blue')).toBeTruthy();
  });

  it('reports the colour that was pressed', () => {
    const { onChange } = sheet('#3B82F6');

    fireEvent.click(screen.getByRole('radio', { name: 'Teal' }));

    expect(onChange).toHaveBeenCalledWith(calendarColours.find((it) => it.name === 'Teal')!.hex);
  });

  it('keeps a colour the palette does not have as a choice, until another is made', () => {
    sheet('#123456');

    const [current, ...rest] = swatches();
    expect(current!.getAttribute('aria-label')).toBe('Current colour');
    expect(current!.getAttribute('aria-checked')).toBe('true');
    expect(rest).toHaveLength(calendarColours.length);
    expect(screen.getByText('Personal · Custom')).toBeTruthy();
  });

  it('closes on Done, having nothing left to commit', () => {
    const { onChange, onDismiss } = sheet('#3B82F6');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
