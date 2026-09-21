// @vitest-environment jsdom
/**
 * Making a calendar (#236, FR-2): a name and a colour, settled together.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { NewCalendarSheet } from '../src/calendar/NewCalendarSheet';
import { calendarColours } from '../src/tokens';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    existingNames: ['Personal', 'Work'],
    onCreate: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<NewCalendarSheet {...props} />);
  return props;
}

const nameField = () => screen.getByLabelText('Name');

describe('the new calendar sheet', () => {
  it('will not create a calendar with no name, because the list could not draw it', () => {
    open();

    const create = screen.getByRole('button', { name: 'Create' });
    expect(create.getAttribute('aria-disabled')).toBe('true');
  });

  it('names the calendar on the action, so the press says what it does', () => {
    open();

    fireEvent.change(nameField(), { target: { value: 'Reading group' } });
    expect(screen.getByRole('button', { name: 'Create Reading group' })).toBeTruthy();
  });

  it('hands back the name and the colour together', () => {
    const props = open();

    fireEvent.change(nameField(), { target: { value: 'Reading group' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Green' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Reading group' }));

    const green = calendarColours.find((it) => it.name === 'Green');
    expect(props.onCreate).toHaveBeenCalledWith('Reading group', green?.hex);
  });

  it('opens on the palette’s first colour, which is 0001’s own default', () => {
    const props = open();

    fireEvent.change(nameField(), { target: { value: 'Reading group' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Reading group' }));

    expect(props.onCreate).toHaveBeenCalledWith('Reading group', calendarColours[0].hex);
  });

  it('takes the name as written, less the space around it', () => {
    const props = open();

    fireEvent.change(nameField(), { target: { value: '  Reading group  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Reading group' }));

    expect(props.onCreate).toHaveBeenCalledWith('Reading group', expect.any(String));
  });

  it('says when a name is already taken, and still lets it through', () => {
    const props = open();

    fireEvent.change(nameField(), { target: { value: 'Work' } });
    expect(screen.getByText(/A calendar is already called Work/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Create Work' }));
    expect(props.onCreate).toHaveBeenCalledWith('Work', expect.any(String));
  });

  it('does not mistake a difference of case for a different calendar', () => {
    open();

    fireEvent.change(nameField(), { target: { value: 'work' } });
    expect(screen.getByText(/A calendar is already called work/)).toBeTruthy();
  });

  it('reads the chosen colour in words, never by the swatch alone', () => {
    open();

    expect(screen.getByText(calendarColours[0].name)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Plum' }));
    expect(screen.getByText('Plum')).toBeTruthy();
  });

  it('forgets a cancelled draft, so the next calendar does not open on it', () => {
    const props = open();

    fireEvent.change(nameField(), { target: { value: 'Abandoned' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(props.onDismiss).toHaveBeenCalled();
    expect(nameField().getAttribute('value')).toBe('');
  });
});
