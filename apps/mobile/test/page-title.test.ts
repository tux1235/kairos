/**
 * The browser tab names the page (WCAG 2.4.2, #727). Every signed-in route had an empty
 * `<title>`, so a reader switching tabs heard nothing about where they were.
 */
import { describe, expect, it } from 'vitest';
import { pageTitle } from '../src/page-title';

describe('pageTitle', () => {
  it('names each tab’s page by what it prints, then the app', () => {
    expect(pageTitle('/')).toBe('Calendar · Kairos');
    expect(pageTitle('/tasks')).toBe('Tasks · Kairos');
    expect(pageTitle('/schedule')).toBe('Schedule job · Kairos');
    expect(pageTitle('/settings')).toBe('Settings · Kairos');
  });

  it('says a Settings page is one, so its Calendar is not the board’s', () => {
    expect(pageTitle('/settings/calendar')).toBe('Calendar · Settings · Kairos');
  });

  it('reads a trailing slash as the same page', () => {
    expect(pageTitle('/tasks/')).toBe('Tasks · Kairos');
  });

  it('falls back to the app’s name off the map', () => {
    expect(pageTitle('/auth/callback')).toBe('Kairos');
  });
});
