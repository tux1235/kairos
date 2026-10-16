// @vitest-environment jsdom
/**
 * The shell's tab bar (#738): the site's navigation on the web, a link to each destination, where
 * the navigator's own bar drew a `tablist` of tabs with no panels.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Text } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { TabBar } from '../src/tab-bar';

afterEach(cleanup);

type Props = ComponentProps<typeof TabBar>;

function bar(focused: 'index' | 'tasks' | 'search' = 'index') {
  const names = ['index', 'tasks', 'search'] as const;
  const routes = names.map((name) => ({ key: `${name}-key`, name, params: undefined }));
  const titles = { index: 'Calendar', tasks: 'Tasks', search: 'Search' };
  const descriptors = Object.fromEntries(
    routes.map((route) => [
      route.key,
      {
        options: {
          title: titles[route.name],
          tabBarIcon: () => <Text>mark</Text>,
          tabBarLabel: ({ children }: { children: string }) => <Text>{children}</Text>,
          // What expo-router makes of `href: null` (Search): no item in the bar.
          ...(route.name === 'search'
            ? { tabBarItemStyle: { display: 'none' }, tabBarStyle: { display: 'none' } }
            : {}),
        },
      },
    ]),
  );
  const navigation = {
    emit: vi.fn(() => ({ defaultPrevented: false })),
    dispatch: vi.fn(),
  };
  const props = {
    state: { key: 'tabs-key', index: names.indexOf(focused), routes },
    descriptors,
    navigation,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  } as unknown as Props;
  render(<TabBar {...props} />);
  return navigation;
}

describe('the tab bar', () => {
  it('is the page’s navigation, a link to each destination, and no tabs (#738)', () => {
    bar();

    const nav = screen.getByRole('navigation');
    const links = Array.from(nav.querySelectorAll('a'));
    expect(links.map((link) => link.textContent)).toEqual(['markCalendar', 'markTasks']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/', '/tasks']);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('marks the live destination as the current page, and only it', () => {
    bar('tasks');

    expect(screen.getByRole('link', { name: /Tasks/ }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: /Calendar/ }).getAttribute('aria-current')).toBeNull();
  });

  it('goes to another destination as the navigator’s own bar did', () => {
    const navigation = bar('index');
    fireEvent.click(screen.getByRole('link', { name: /Tasks/ }));

    expect(navigation.emit).toHaveBeenCalledWith({
      type: 'tabPress',
      target: 'tasks-key',
      canPreventDefault: true,
    });
    expect(navigation.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'tabs-key', type: 'NAVIGATE' }),
    );
  });

  it('only says it was pressed on the live one, which a stack under it pops to its root on', () => {
    const navigation = bar('index');
    fireEvent.click(screen.getByRole('link', { name: /Calendar/ }));

    expect(navigation.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'tabPress' }));
    expect(navigation.dispatch).not.toHaveBeenCalled();
  });

  it('leaves a press with a modifier key to the browser: a new tab, not this one', () => {
    const navigation = bar('index');
    fireEvent.click(screen.getByRole('link', { name: /Tasks/ }), { ctrlKey: true });

    expect(navigation.emit).not.toHaveBeenCalled();
  });

  it('stands down where the screen asks it to, as Search does', () => {
    bar('search');

    expect(getComputedStyle(screen.getByRole('navigation', { hidden: true })).display).toBe('none');
  });
});
