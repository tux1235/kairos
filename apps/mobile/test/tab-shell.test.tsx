// @vitest-environment jsdom
/**
 * The tab bar's destinations, as the shell registers them.
 *
 * Settings is a stack. Left on Calendar or Account, it used to open there again the next time
 * its tab was pressed (#592). The owner wants it at its root every time. Pressing the tab while
 * already in Settings pops it already (the stack's own `tabPress`); leaving the tab is what the
 * option covers.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import { Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RootLayout from '../app/(app)/_layout';
import { tabScreens } from './expo-router';

const head = vi.hoisted(() => vi.fn(() => null));
vi.mock('expo-router/head', () => ({ default: head }));

afterEach(() => {
  cleanup();
  head.mockClear();
});

describe('the tab shell', () => {
  it('returns Settings to its root when the tab is left (#592)', async () => {
    render(<RootLayout />);

    await waitFor(() => expect(tabScreens().map((s) => s.name)).toContain('settings'));
    const settings = tabScreens().find((s) => s.name === 'settings');
    expect(settings?.options?.popToTopOnBlur).toBe(true);
  });

  it('names the browser tab on the web only (#727)', async () => {
    render(<RootLayout />);
    await waitFor(() => expect(head).toHaveBeenCalled());
  });

  // iOS's Head hands each page to Handoff, which alerts on every render without an origin.
  it('renders no Head on iOS', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    try {
      render(<RootLayout />);
      await waitFor(() => expect(tabScreens().map((s) => s.name)).toContain('settings'));
      expect(head).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    }
  });
});
