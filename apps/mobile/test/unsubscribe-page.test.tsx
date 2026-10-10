// @vitest-environment jsdom
/**
 * `/unsubscribe/{token}` on the web (#580, #459, NFR-5): an invitation email's visible link opens
 * it, and one confirm stops every email from Kairos to that address. Nothing is sent on load: a
 * mail scanner that follows the link must not unsubscribe anyone.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UnsubscribeRoute from '../app/unsubscribe/[token]';
import { router } from 'expo-router';

vi.mock('expo-router/head', () => ({ default: () => null }));

const API_URL = 'http://api.test';
let status: number;
let requests: { method: string; url: string }[];

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = API_URL;
  status = 204;
  requests = [];
  router.setParams({ token: 'u1' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      requests.push({ method: init.method ?? 'GET', url });
      return new Response(null, { status });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_API_URL;
});

async function confirm() {
  render(<UnsubscribeRoute />);
  expect(requests).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Unsubscribe' }));
  await act(async () => {});
}

describe('the unsubscribe page', () => {
  it('asks first, then stops every email from Kairos to the address', async () => {
    await confirm();
    expect(requests).toEqual([{ method: 'POST', url: `${API_URL}/v1/email/unsubscribe/u1` }]);
    expect(screen.getByText('Done. Kairos won’t email this address again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unsubscribe' })).toBeNull();
  });

  it('says a link that doesn’t work doesn’t', async () => {
    status = 404;
    await confirm();
    expect(
      screen.getByText('This link doesn’t work. It may be from an old email, or cut short.'),
    ).toBeTruthy();
  });

  it('says to try again when it can’t be done now, and keeps the button', async () => {
    status = 503;
    await confirm();
    expect(screen.getByText('Kairos can’t be reached right now. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unsubscribe' })).toBeTruthy();
  });
});
