import { Stack } from 'expo-router';
import { useColour } from '@kairos/ui';
import { ScheduleRunProvider } from '../../../src/schedule-run';

/**
 * The Schedule tab is a stack (#364): the job's form, and over it the result of making it.
 *
 * Pushing the result keeps the form mounted, so its draft — held in the form's memory — is there
 * on the way back, ready to change and make again. The job just submitted is held here, above
 * both. As in Settings, every screen draws the board's own header, and the ground is the bench.
 */
export const unstable_settings = { initialRouteName: 'index' };

export default function ScheduleLayout() {
  const colour = useColour();
  return (
    <ScheduleRunProvider>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colour.background } }}
      />
    </ScheduleRunProvider>
  );
}
