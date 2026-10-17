// @vitest-environment jsdom
/**
 * The tab tutorials (#609): three slides the first time a tab is opened, closed for good however
 * they are closed, and brought back from Settings.
 *
 * The tab screens are rendered under a `TutorialProvider` given what the device has seen, the
 * way `renderScreen` gives `SettingsProvider` its settings. The device copy itself is
 * `window.localStorage` here, emptied between tests by `test/setup.ts`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Sheet, ThemeProvider } from '@kairos/ui';
import TasksScreen from '../app/(app)/tasks';
import SystemSettings from '../app/(app)/settings/system';
import { TutorialProvider, useTabTutorial } from '../src/tutorials';
import { NONE_SEEN, TUTORIALS_KEY } from '../src/tutorial-storage';
import { renderScreen } from './screen';

afterEach(cleanup);

async function stored() {
  const raw = await AsyncStorage.getItem(TUTORIALS_KEY);
  return raw === null ? null : JSON.parse(raw);
}

describe('a tab tutorial', () => {
  it('shows the first time the tab is opened, and turns with Next', async () => {
    renderScreen(
      <TutorialProvider initial={NONE_SEEN}>
        <TasksScreen />
      </TutorialProvider>,
    );

    expect(await screen.findByText('Add a task')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('tutorial-slide').textContent).toContain('Tick it off, group it');
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('tutorial-slide').textContent).toContain('On the calendar too');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('On the calendar too')).toBeNull();
    expect(await stored()).toEqual({ calendar: false, tasks: true, schedule: false });
  });

  it('is closed for good by ✕ on its first slide', async () => {
    renderScreen(
      <TutorialProvider initial={NONE_SEEN}>
        <TasksScreen />
      </TutorialProvider>,
    );
    await screen.findByText('Add a task');

    fireEvent.click(screen.getByRole('button', { name: 'Close tutorial' }));
    expect(screen.queryByText('Add a task')).toBeNull();
    expect((await stored()).tasks).toBe(true);
  });

  it('does not show once this device has seen it', async () => {
    await AsyncStorage.setItem(TUTORIALS_KEY, JSON.stringify({ tasks: true }));
    renderScreen(
      <TutorialProvider>
        <TasksScreen />
      </TutorialProvider>,
    );

    await screen.findByText('Nothing to do yet.');
    await act(async () => {});
    expect(screen.queryByText('Add a task')).toBeNull();
  });

  it('reads an untouched device as not seen', async () => {
    renderScreen(
      <TutorialProvider>
        <TasksScreen />
      </TutorialProvider>,
    );

    expect(await screen.findByText('Add a task')).toBeTruthy();
  });

  it('waits for another open sheet to close', async () => {
    function Probe({ other }: { other: boolean }) {
      const tutorial = useTabTutorial('schedule', true);
      return (
        <>
          <Sheet visible={other} title="Radar" onDismiss={() => {}}>
            <Text>Something else</Text>
          </Sheet>
          {tutorial.sheet}
        </>
      );
    }
    const tree = (other: boolean) => (
      <SafeAreaProvider>
        <ThemeProvider initial="light" systemScheme="light">
          <TutorialProvider initial={NONE_SEEN}>
            <Probe other={other} />
          </TutorialProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );

    const { rerender } = render(tree(true));
    await act(async () => {});
    expect(screen.queryByText('Describe the job in five steps')).toBeNull();

    rerender(tree(false));
    expect(await screen.findByText('Describe the job in five steps')).toBeTruthy();
  });
});

describe('Show tutorials again', () => {
  it('brings every tab’s tutorial back', async () => {
    renderScreen(
      <TutorialProvider initial={{ calendar: true, tasks: true, schedule: false }}>
        <SystemSettings />
      </TutorialProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show tutorials again' }));

    expect(await stored()).toEqual(NONE_SEEN);
    expect(screen.getByText('Each tab shows its slides the next time you open it.')).toBeTruthy();
  });

  it('is held back while no tutorial has been seen', () => {
    renderScreen(
      <TutorialProvider initial={NONE_SEEN}>
        <SystemSettings />
      </TutorialProvider>,
    );

    const button = screen.getByRole('button', { name: 'Show tutorials again' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });
});
