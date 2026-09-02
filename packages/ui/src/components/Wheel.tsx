import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';
import {
  WHEEL_HEIGHT,
  WHEEL_ITEM_HEIGHT,
  WHEEL_PADDING,
  indexAtOffset,
  indexOfValue,
  offsetForIndex,
} from './wheel-geometry';
import type { WheelOption } from './wheel-geometry';

/**
 * How long the wheel has to be still before its resting row is taken as the answer.
 *
 * The web target has no momentum event to listen for — `react-native-web` never emits
 * `onMomentumScrollEnd`, because the DOM has nothing to emit it from — so quiet is the only
 * signal both targets share. Long enough not to fire mid-flick, short enough that the value
 * follows the finger rather than arriving after it.
 */
const SETTLE_MS = 140;

export interface WheelProps {
  /** The accessible name of the column: `Start time hour`. Every row is named under it. */
  label: string;
  options: readonly WheelOption[];
  value: number;
  onChange: (value: number) => void;
}

/**
 * One column of a picker: a list scrolled to the value under the band.
 *
 * **Why this and not the +/- stepper it replaces.** Stepping was set to the quarter-hour because
 * a step has to be worth a press, which made every other minute unreachable and made a date three
 * weeks out thirty presses away. A wheel is the control every phone already uses for exactly this
 * — a spin is coarse and fast, and the value under the band is exact.
 *
 * **Why not the platform picker.** Same reason as before (ADR-004): `@react-native-community
 * /datetimepicker` is a native module, and Kairos ships one component tree to iOS, Android *and*
 * web. This is built from a `ScrollView`, which all three have.
 *
 * Every row is also a button. The spin is the fast path for a person holding the phone; the rows
 * are the only path for a screen reader, a keyboard, or a switch — and they are what the
 * component's tests press, since jsdom scrolls nothing.
 */
export function Wheel({ label, options, value, onChange }: WheelProps) {
  const colour = useColour();
  const scroller = useRef<ScrollView>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const index = indexOfValue(options, value);

  // The wheel follows the value it is given, not only the value it was spun to: choosing
  // February moves a day wheel resting on the 31st, and it has to be seen to move.
  useEffect(() => {
    scroller.current?.scrollTo({ y: offsetForIndex(index), animated: false });
  }, [index]);

  useEffect(() => () => clearSettle(settle), []);

  return (
    <View style={styles.column}>
      <ScrollView
        ref={scroller}
        // Native snapping. The web target ignores both and is snapped by `commit` below, which
        // is the same code path that reads the value, so the two cannot disagree about where
        // the wheel came to rest.
        snapToInterval={WHEEL_ITEM_HEIGHT}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        contentContainerStyle={styles.list}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const offset = event.nativeEvent.contentOffset.y;
          clearSettle(settle);
          settle.current = setTimeout(() => commit(offset), SETTLE_MS);
        }}
      >
        {options.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${option.label}`}
            accessibilityState={{ selected: option.value === value }}
            aria-selected={option.value === value}
            onPress={() => onChange(option.value)}
            style={styles.item}
          >
            <Text
              variant={option.value === value ? 'heading' : 'body'}
              tone={option.value === value ? 'default' : 'muted'}
              numeric
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* The band is drawn over the list and takes no touches: the rows underneath are still
          the buttons. It is the whole affordance — without it a wheel is a list that happens to
          have stopped somewhere — and it is drawn in the cord, because what it marks is a
          selection, which is the cord's job everywhere else in the product. */}
      <View style={styles.band}>
        <View style={[styles.bandRule, { backgroundColor: colour.accent }]} />
        <View style={[styles.bandRule, { backgroundColor: colour.accent }]} />
      </View>
    </View>
  );

  function commit(offset: number) {
    const next = options[indexAtOffset(offset, options.length)];
    if (next === undefined) return;
    scroller.current?.scrollTo({
      y: offsetForIndex(indexOfValue(options, next.value)),
      animated: true,
    });
    if (next.value !== value) onChange(next.value);
  }
}

function clearSettle(settle: { current: ReturnType<typeof setTimeout> | null }) {
  if (settle.current !== null) clearTimeout(settle.current);
  settle.current = null;
}

export interface WheelGroupProps {
  /** The columns, in the order they are read. */
  children: ReactNode;
}

/**
 * The columns of one picker, side by side under a single selection band.
 *
 * The band belongs to the group rather than to a column, because it reads as one band across the
 * whole control — three columns each drawing their own would break at every seam.
 */
export function WheelGroup({ children }: WheelGroupProps) {
  const colour = useColour();

  return <View style={[styles.group, { backgroundColor: colour.surfaceMuted }]}>{children}</View>;
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    height: WHEEL_HEIGHT,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  column: { flex: 1, minWidth: 0 },
  list: { paddingVertical: WHEEL_PADDING },
  item: { height: WHEEL_ITEM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  band: {
    position: 'absolute',
    // The rows under the band are the buttons; the band is a mark, and takes no touches.
    pointerEvents: 'none',
    left: 0,
    right: 0,
    top: WHEEL_PADDING,
    height: WHEEL_ITEM_HEIGHT,
    justifyContent: 'space-between',
  },
  bandRule: { height: 1 },
});
