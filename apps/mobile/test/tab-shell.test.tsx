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
import { afterEach, describe, expect, it } from 'vitest';
import RootLayout from '../app/(app)/_layout';
import { tabScreens } from './expo-router';

afterEach(cleanup);

describe('the tab shell', () => {
  it('returns Settings to its root when the tab is left (#592)', async () => {
    render(<RootLayout />);

    await waitFor(() => expect(tabScreens().map((s) => s.name)).toContain('settings'));
    const settings = tabScreens().find((s) => s.name === 'settings');
    expect(settings?.options?.popToTopOnBlur).toBe(true);
  });
});
