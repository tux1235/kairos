// @vitest-environment jsdom
/**
 * Subscribing to a calendar by its address (#160, FR-10).
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderBoard } from './board';
import { SubscribeSheet } from '../src/components/SubscribeSheet';

afterEach(cleanup);

function open(overrides: Record<string, unknown> = {}) {
  const props = {
    visible: true,
    busy: false,
    error: null,
    onSubscribe: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
  renderBoard(<SubscribeSheet {...props} />);
  return props;
}

const subscribe = () => screen.getByRole('button', { name: 'Subscribe' });

describe('the subscribe sheet', () => {
  it('holds Subscribe until there is an address', () => {
    open();
    expect(subscribe().getAttribute('aria-disabled')).toBe('true');

    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '   ' } });
    expect(subscribe().getAttribute('aria-disabled')).toBe('true');
  });

  it('hands back the address, less the space a paste brings with it', () => {
    const props = open();

    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: ' webcal://example.com/holidays.ics\n' },
    });
    fireEvent.click(subscribe());

    expect(props.onSubscribe).toHaveBeenCalledWith('webcal://example.com/holidays.ics', true);
  });

  it('makes an overlay unless Overlay is switched off (#655)', () => {
    const props = open({ initialUrl: 'webcal://example.com/mine.ics' });
    const overlay = screen.getByRole('switch', { name: 'Overlay' });
    expect(overlay.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(overlay);
    fireEvent.click(subscribe());

    expect(props.onSubscribe).toHaveBeenCalledWith('webcal://example.com/mine.ics', false);
  });

  it('says what a subscription is: read-only, kept up to date, left by deleting it', () => {
    open();

    expect(screen.getByText(/read-only here and kept up to date/)).toBeTruthy();
    expect(screen.getByText(/Delete the calendar to unsubscribe/)).toBeTruthy();
  });

  it('states a refusal in the sheet, and is not pressed twice while it runs', () => {
    open({ error: 'Nothing at that address is a calendar.', busy: true });

    expect(screen.getByText('Nothing at that address is a calendar.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: 'https://example.com/x.ics' },
    });
    expect(subscribe().getAttribute('aria-disabled')).toBe('true');
  });
});
