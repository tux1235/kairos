import { useRef } from 'react';
import { Animated, PanResponder, StyleSheet } from 'react-native';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../motion';

export interface SwipePagerProps {
  /** A swipe was let go past the threshold: `1` to the next page, `-1` to the previous one. */
  onStep: (direction: -1 | 1) => void;
  children: ReactNode;
}

/** How far a drag must travel sideways before the board takes it from the scroller. */
const CLAIM = 12;
/** How much more sideways than up or down it must be, so a vertical scroll is never stolen. */
const SIDEWAYS = 1.5;
/** How far, or how fast, a let-go drag must have gone to turn the page. */
const TURN_DISTANCE = 60;
const TURN_VELOCITY = 0.4;
/** How far the board follows the finger: a third of the drag, so it feels held, not thrown. */
const FOLLOW = 0.33;

/**
 * The board's paging: swipe left for the next page, right for the previous (owner, 2026-10-05,
 * #507). The board follows the finger a little and springs back as it turns, so the gesture is
 * felt; under Reduce Motion it does not move at all and the page simply changes.
 *
 * It claims only a drag that is clearly sideways, so the time grid's vertical scroll and every
 * press inside it are untouched. A screen reader pages from the header's numeral instead, and a
 * keyboard on the web target with the arrow keys (the screen wires those).
 */
export function SwipePager({ onStep, children }: SwipePagerProps) {
  const reducedMotion = useReducedMotion();
  const offset = useRef(new Animated.Value(0)).current;
  // The latest callback, read by the responder created once below.
  const step = useRef(onStep);
  step.current = onStep;
  const still = useRef(reducedMotion);
  still.current = reducedMotion;

  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        Math.abs(gesture.dx) > CLAIM && Math.abs(gesture.dx) > Math.abs(gesture.dy) * SIDEWAYS,
      onPanResponderMove: (_event, gesture) => {
        if (!still.current) offset.setValue(gesture.dx * FOLLOW);
      },
      onPanResponderRelease: (_event, gesture) => {
        const turned = Math.abs(gesture.dx) > TURN_DISTANCE || Math.abs(gesture.vx) > TURN_VELOCITY;
        if (turned) step.current(gesture.dx < 0 ? 1 : -1);
        Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      },
    }),
  ).current;

  return (
    <Animated.View
      {...responder.panHandlers}
      style={[styles.pager, { transform: [{ translateX: offset }] }]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pager: { flex: 1 },
});
