// @vitest-environment jsdom
/**
 * A press straight after a wait lands on the button as it is drawn (#746).
 *
 * `react-native-web` hands a Pressable its `onPress` and `disabled` in a passive effect, one step
 * after the DOM shows them. An update that arrives from a promise (a store's read, a server's
 * answer) is committed by React's scheduler, which runs that effect as a task of its own, and
 * yields between them once it has worked for about 5 ms. Testing Library's `findBy` resolves on
 * the DOM and waits one `setTimeout(0)`; on a loaded runner that timer can come due before the
 * scheduler's next turn, so the test's click reached a button still configured as it was a
 * render ago. That was the schedule screen's Make the schedule doing nothing ("Checking…" is the
 * same Button, disabled) and the Tasks tab's New group opening no sheet.
 *
 * This draws the gap on purpose: a render slow enough to make the scheduler yield, and a chain
 * of microtasks that holds the loop past 1 ms, so the timer is due before the effect runs.
 * `test/setup.ts` closes it by waiting on the scheduler itself.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { Button, Text, ThemeProvider } from '@kairos/ui';

afterEach(cleanup);

function spin(ms: number) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // A render that takes this long makes React's scheduler yield before the effects.
  }
}

function Slow() {
  spin(12);
  // Long enough a chain to run after Testing Library has set its timer, then hold the loop.
  useLayoutEffect(() => {
    let chain = Promise.resolve();
    for (let hop = 0; hop < 40; hop += 1) chain = chain.then(() => {});
    void chain.then(() => spin(4));
  }, []);
  return null;
}

function Gate() {
  const [ready, setReady] = useState(false);
  const [pressed, setPressed] = useState(0);
  useEffect(() => {
    void Promise.resolve().then(() => setReady(true));
  }, []);
  return (
    <>
      {ready ? <Slow /> : null}
      <Text>{ready ? 'Ready' : 'Reading'}</Text>
      <Button label="Go" disabled={!ready} onPress={() => setPressed((it) => it + 1)} />
      <Text>{`Pressed ${pressed}`}</Text>
    </>
  );
}

it('presses a button enabled by an update that arrived after a wait (#746)', async () => {
  render(
    <ThemeProvider initial="light" systemScheme="light">
      <Gate />
    </ThemeProvider>,
  );

  await screen.findByText('Ready');
  fireEvent.click(screen.getByRole('button', { name: 'Go' }));

  expect(screen.getByText('Pressed 1')).toBeTruthy();
});
