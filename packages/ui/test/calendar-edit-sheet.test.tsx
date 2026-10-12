// @vitest-environment jsdom
/**
 * Editing a calendar (FR-13, FR-2; #385): its colour, one of the palette applied the moment it is
 * pressed, and — for a calendar made in the app — its name, committed when the sheet closes.
 */
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { CalendarEditSheet } from '../src/calendar/CalendarEditSheet';
import { calendarColours, inkFor } from '../src/tokens';

afterEach(cleanup);

function sheet(colour: string, renamable = false, name = 'Personal', overlay = false) {
  const onChange = vi.fn();
  const onOverlayChange = vi.fn();
  const onRename = vi.fn();
  const onDismiss = vi.fn();
  renderBoard(
    <CalendarEditSheet
      calendar={{ name, colour, renamable, overlay }}
      onChange={onChange}
      onOverlayChange={onOverlayChange}
      onRename={onRename}
      onDismiss={onDismiss}
    />,
  );
  return { onChange, onOverlayChange, onRename, onDismiss };
}

function swatches(): HTMLElement[] {
  return within(screen.getByRole('radiogroup', { name: 'Colour' })).getAllByRole('radio');
}

describe('CalendarEditSheet', () => {
  it('shows nothing while no calendar is being edited', () => {
    renderBoard(
      <CalendarEditSheet
        calendar={null}
        onChange={vi.fn()}
        onOverlayChange={vi.fn()}
        onRename={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('switches any calendar to an overlay and back, at once (#655)', () => {
    const plain = sheet('#3B82F6');
    const overlay = screen.getByRole('switch', { name: 'Overlay' });
    expect(overlay.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(overlay);
    expect(plain.onOverlayChange).toHaveBeenCalledWith(true);
    expect(plain.onDismiss).not.toHaveBeenCalled();
    cleanup();

    const drawn = sheet('#3B82F6', false, 'Timetable', true);
    fireEvent.click(screen.getByRole('switch', { name: 'Overlay' }));
    expect(drawn.onOverlayChange).toHaveBeenCalledWith(false);
  });

  it('is titled Edit calendar', () => {
    sheet('#3B82F6');
    expect(screen.getByText('Edit calendar')).toBeTruthy();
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

  it('fills each swatch with the ink its colour prints in, not the stored hex (#507)', () => {
    sheet('#3B82F6');

    const drawn = swatches().map(
      (it) => Array.from(it.querySelectorAll<HTMLElement>('div')).at(-1)!.style.backgroundColor,
    );
    const printed = calendarColours.map((it) => {
      const ink = inkFor(it.hex, 'light');
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(ink.slice(at, at + 2), 16));
      return `rgb(${r}, ${g}, ${b})`;
    });
    expect(drawn).toEqual(printed);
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
    const { onChange, onRename, onDismiss } = sheet('#3B82F6');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(onRename).not.toHaveBeenCalled();
  });

  describe('a calendar that cannot be renamed', () => {
    it('offers no name field, and says which calendars can be', () => {
      sheet('#3B82F6');
      expect(screen.queryByLabelText('Name')).toBeNull();
      expect(screen.getByText('Only a calendar made in Kairos can be renamed.')).toBeTruthy();
    });
  });

  describe('a calendar made in the app', () => {
    it('offers its name to edit, and commits the new one on Done', () => {
      const { onRename, onDismiss } = sheet('#3B82F6', true, 'Reading');

      const name = screen.getByLabelText('Name') as HTMLInputElement;
      expect(name.value).toBe('Reading');
      fireEvent.change(name, { target: { value: '  Reading group ' } });
      // Nothing is written while it is typed: a name is one change, not one per key.
      expect(onRename).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onRename).toHaveBeenCalledWith('Reading group');
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('writes nothing when the name is unchanged', () => {
      const { onRename } = sheet('#3B82F6', true, 'Reading');
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onRename).not.toHaveBeenCalled();
    });

    it('keeps the old name when the field is left empty, and says so first', () => {
      const { onRename } = sheet('#3B82F6', true, 'Reading');
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  ' } });
      expect(
        screen.getByText('A calendar needs a name. Left empty, it stays Reading.'),
      ).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onRename).not.toHaveBeenCalled();
    });
  });
});
