import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Whether the platform has been asked to reduce motion.
 *
 * The station clock's sweep is the one continuous animation in Kairos, so it is also the one
 * thing that has to stop cleanly when a user has said no to movement (NFR-6). Defaults to `true`
 * until the platform answers: a frame of stillness is a better failure than a frame of motion
 * someone asked not to see.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (live) setReduced(enabled);
      })
      .catch(() => {
        if (live) setReduced(false);
      });

    // `react-native-web` does not implement this listener, so the subscription is optional:
    // the initial read above is what carries the setting there, and it is enough — a viewer
    // does not change their motion preference mid-session on the web target.
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}

/**
 * Re-renders on every wall-clock minute boundary, and only then.
 *
 * The now rail has to step with the minute or it is decoration. Scheduling to the *boundary*
 * rather than every 60s keeps it from drifting into the middle of a minute and stepping visibly
 * late, which on a timetable is the one error nobody forgives.
 */
export function useMinuteTick(): number {
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const schedule = () => {
      const now = Date.now();
      timer = setTimeout(
        () => {
          setTick(Date.now());
          schedule();
        },
        60_000 - (now % 60_000),
      );
    };

    schedule();
    return () => clearTimeout(timer);
  }, []);

  return tick;
}
