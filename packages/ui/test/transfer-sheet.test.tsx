// @vitest-environment jsdom
/**
 * Moving a calendar in or out as an `.ics` file (#72, FR-10).
 *
 * What is asserted is the sheet's promise: it never exports or imports on a press that did not
 * name what it does, a transfer that loses something says so first, and an import's result is
 * stated in the sheet, reasons included. The wiring to the server and the files is
 * `apps/mobile/test/calendar-transfer.test.tsx`'s.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { TransferSheet } from '../src/calendar/TransferSheet';
import type { TransferSheetProps } from '../src/calendar/TransferSheet';

afterEach(cleanup);

const CALENDARS = [
  { id: 'c1', name: 'Personal', colour: '#1A4FD6' },
  { id: 'c2', name: 'Work', colour: '#2E7D32' },
];

function renderSheet(overrides: Partial<TransferSheetProps> = {}) {
  const props: TransferSheetProps = {
    visible: true,
    direction: 'export',
    calendars: CALENDARS,
    step: { kind: 'choose' },
    onChoose: vi.fn(),
    onRetry: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<TransferSheet {...props} />);
  return props;
}

describe('TransferSheet — choosing a calendar', () => {
  it('offers each calendar as the press that picks it', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Export, Work' }));
    expect(props.onChoose).toHaveBeenCalledWith('c2');
  });

  it('names the file being imported, and asks where it goes', () => {
    renderSheet({ direction: 'import', fileName: 'term.ics' });

    expect(screen.getByText('term.ics')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import into, Personal' })).toBeTruthy();
  });

  it('offers an import a new overlay calendar as its last row, and an export none (#655)', () => {
    const onChooseNewOverlay = vi.fn();
    const props = renderSheet({ direction: 'import', onChooseNewOverlay });

    const rows = screen.getAllByRole('button', { name: /^Import into, / });
    expect(rows.at(-1)?.getAttribute('aria-label')).toBe('Import into, a new overlay calendar');
    expect(screen.getByText(/never a clash or busy time/)).toBeTruthy();
    fireEvent.click(rows.at(-1)!);
    expect(onChooseNewOverlay).toHaveBeenCalledTimes(1);
    expect(props.onChoose).not.toHaveBeenCalled();
    cleanup();

    renderSheet({ onChooseNewOverlay });
    expect(screen.queryByText('New overlay calendar')).toBeNull();
  });

  it('leaves with Cancel and nothing chosen', () => {
    const props = renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onChoose).not.toHaveBeenCalled();
  });
});

describe('TransferSheet — working, failing and done', () => {
  it('holds the action while the server works, so it cannot be pressed twice', () => {
    const props = renderSheet({
      direction: 'import',
      step: { kind: 'working', calendarName: 'Work' },
    });

    expect(screen.getByText('Importing into Work…')).toBeTruthy();
    const action = screen.getByRole('button', { name: 'Importing…' });
    fireEvent.click(action);
    expect(props.onRetry).not.toHaveBeenCalled();
  });

  it('states a failure with nothing done, and offers to try again', () => {
    const props = renderSheet({ step: { kind: 'failed', calendarName: 'Work' } });

    expect(
      screen.getByText(/can’t reach your account right now, so nothing was exported/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it('reports what came in and what was skipped, with each reason and its count', () => {
    const props = renderSheet({
      direction: 'import',
      step: {
        kind: 'imported',
        calendarName: 'Work',
        imported: 42,
        updated: 0,
        skipped: ['missing DTEND', 'missing SUMMARY', 'missing DTEND'],
      },
    });

    expect(screen.getByText('42 events imported into Work.')).toBeTruthy();
    expect(screen.getByText('3 couldn’t be read:')).toBeTruthy();
    expect(screen.getByText('missing DTEND (2)')).toBeTruthy();
    expect(screen.getByText('missing SUMMARY')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('says one event, and says so when a file had none', () => {
    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 1, updated: 0, skipped: [] },
    });
    expect(screen.getByText('1 event imported into Work.')).toBeTruthy();
    cleanup();

    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 0, updated: 0, skipped: [] },
    });
    expect(screen.getByText('The file had no events in it, so nothing was imported.')).toBeTruthy();
  });

  it('counts events the calendar already had as updated, not imported', () => {
    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 3, updated: 2, skipped: [] },
    });
    expect(
      screen.getByText('3 events imported into Work. 2 were already there and were updated.'),
    ).toBeTruthy();
    cleanup();

    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 0, updated: 1, skipped: [] },
    });
    expect(screen.getByText('1 event was already in Work and was updated.')).toBeTruthy();
    cleanup();

    renderSheet({
      direction: 'import',
      step: { kind: 'imported', calendarName: 'Work', imported: 0, updated: 4, skipped: [] },
    });
    expect(screen.getByText('4 events were already in Work and were updated.')).toBeTruthy();
  });
});
