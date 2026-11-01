import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';
import {
  WHEEL_EDGE_OPACITY,
  WHEEL_HEIGHT,
  WHEEL_ITEM_HEIGHT,
  WHEEL_PADDING,
  indexAtOffset,
  indexOfValue,
  loopHome,
  loopRepeats,
  offsetForIndex,
} from './wheel-geometry';
import type { WheelOption } from './wheel-geometry';

/**
 * How long the wheel has to be still before it is snapped onto its row.
 *
 * The web target has no momentum event to listen for — `react-native-web` never emits
 * `onMomentumScrollEnd`, because the DOM has nothing to emit it from — so quiet is the only
 * signal both targets share. Long enough not to fire mid-flick, and a native coast is waited out
 * by its momentum events instead, since its slow tail can outlast it (#829). The value does not
 * wait for it (#782): the row in the band is reported as it arrives there.
 */
const SETTLE_MS = 140;

/** How far from the band a row has fallen all the way to `WHEEL_EDGE_OPACITY`. */
const FADE_DISTANCE = 2 * WHEEL_ITEM_HEIGHT;
const EDGE_SCALE = 0.82;
/** The band the value rests in, and the paper it is masked back into at either end. */
const MASK_HEIGHT = WHEEL_PADDING;

export interface WheelProps {
  /** The accessible name of the column: `Start time hour`. Every row is named under it. */
  label: string;
  options: readonly WheelOption[];
  value: number;
  onChange: (value: number) => void;
  /**
   * Which edge the readings sit against. Two columns that make **one** value — an hour and its
   * minute — face each other so they read as a clock rather than as two lists; a date's three
   * columns are each their own field and stay centred.
   */
  align?: 'start' | 'center' | 'end';
  /**
   * Whether the two ends join, so `00` is the row after `59` and a spin never runs out.
   *
   * For a wheel whose values are a **cycle** — the hours of a day, the minutes of an hour — where
   * stopping dead at one end is an edge the thing being set does not have: crossing midnight
   * meant reversing and spinning the whole column back. Not for a wheel whose ends are ends: a
   * bounded range of years, or a working day that has to start before it finishes.
   */
  loop?: boolean;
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
 * **Why it fades.** A flat list of evenly weighted rows between two rules is a list; what makes a
 * wheel legible is that the rows fall away from the band, so the eye is pulled to the one value
 * that counts before it reads any of them. The falloff is driven by the scroll position itself
 * through `Animated`, on the native driver, so it tracks the finger rather than snapping when the
 * value changes.
 *
 * Every row is also a button. The spin is the fast path for a person holding the phone; the rows
 * are the only path for a screen reader, a keyboard, or a switch — and they are what the
 * component's tests press, since jsdom scrolls nothing.
 */
export function Wheel({
  label,
  options,
  value,
  onChange,
  align = 'center',
  loop = false,
}: WheelProps) {
  const colour = useColour();
  const scroller = useRef<ScrollView>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A native coast under way: the wheel is not settled until it ends, however slow its tail.
  const coasting = useRef(false);
  const offset = useRef(new Animated.Value(0)).current;

  // A looping wheel is the same options laid end to end: the middle copy is the one it rests in
  // and the rest are run-up, so a flick off either end meets more rows rather than the rubber
  // band. One copy and no run-up is the wheel exactly as it was before.
  const count = options.length;
  const repeats = loop ? loopRepeats(count) : 1;
  const home = loopHome(count, repeats);
  const rows = repeats === 1 ? options : Array.from({ length: repeats }, () => options).flat();
  const index = home + indexOfValue(options, value);

  // The row in the band while a spin is under way, and `null` at rest.
  const spun = useRef<number | null>(null);

  // The wheel follows the value it is given, not only the value it was spun to: choosing
  // February moves a day wheel resting on the 31st, and it has to be seen to move. Not while it
  // spins, though: the value is then the one it just reported, a row or two behind the finger,
  // and scrolling to it would drag the spin back. `commit` puts it right once it rests.
  useEffect(() => {
    if (spun.current !== null) return;
    scroller.current?.scrollTo({ y: offsetForIndex(index), animated: false });
  }, [index]);

  useEffect(() => () => clearSettle(settle), []);

  // The scroll event is made once, so it is not re-attached to the native list on every row a
  // spin reports; what it does is the latest render's, which knows the value the form holds now.
  const scrolled = useRef((_y: number) => {});
  scrolled.current = (y) => {
    clearSettle(settle);
    // Every row that reaches the band is the answer the moment it does (#782). Done, a tap
    // outside and Save all read the form, and a flick coasts for a second before it rests: the
    // form has to hold what the band shows, not what it showed when the wheel last stopped.
    const at = indexAtOffset(y, rows.length);
    if (at !== spun.current) {
      spun.current = at;
      const next = rows[at];
      if (next !== undefined && next.value !== value) onChange(next.value);
    }
    if (!coasting.current) settle.current = setTimeout(() => settled.current(y), SETTLE_MS);
  };
  const settled = useRef((_y: number) => {});
  settled.current = commit;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: offset } } }], {
        useNativeDriver: true,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
          scrolled.current(event.nativeEvent.contentOffset.y),
      }),
    [offset],
  );

  // A row is pressed through this, which never changes, so a value reported mid-spin re-renders
  // the two rows whose selection moved rather than every row in every copy.
  const report = useRef(onChange);
  report.current = onChange;
  const pick = useCallback((next: number) => report.current(next), []);

  return (
    <View style={styles.column}>
      <Animated.ScrollView
        ref={scroller}
        // Native snapping on iOS, which bends a coast's deceleration to end on a row. Not on
        // Android, whose snap clamps the fling at the row it predicts, with a boost to reach it,
        // so a hard flick stopped dead with speed still in it (#829). There, as on the web target
        // (which ignores both), the coast runs out on its own and `commit` glides the nearest
        // row into the band: Android's own pickers end that way. `commit` is the code path that
        // reads the value, so the two cannot disagree about where the wheel came to rest.
        snapToInterval={Platform.OS === 'android' ? undefined : WHEEL_ITEM_HEIGHT}
        // On Android a nested `ScrollView` does not receive a drag at all unless it says so: the
        // parent claims the gesture, the wheel never moves, and the rows underneath are left as
        // the only way to change a value — a wheel you can only tap, one row at a time. The
        // editor's picker now opens on the sheet's docked plane rather than inside the form's
        // scroller, so nothing here is nested today; this stays because a wheel is a scroller
        // and the next caller that does nest one should not have to find this out on a phone.
        nestedScrollEnabled
        // `normal` (0.998) rather than `fast` (0.99): the same flick carries roughly ten times as
        // far, which is what makes a spin worth doing. A picker that stops within two rows of the
        // finger however hard it is thrown is a stepper wearing a wheel's clothes, and crossing an
        // hour on the minute column would take six flicks.
        decelerationRate="normal"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        contentContainerStyle={styles.list}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          coasting.current = false;
        }}
        onMomentumScrollBegin={() => {
          coasting.current = true;
          clearSettle(settle);
        }}
        onMomentumScrollEnd={(event) => {
          coasting.current = false;
          clearSettle(settle);
          settled.current(event.nativeEvent.contentOffset.y);
        }}
      >
        {rows.map((option, position) => {
          // Run-up rows are for the finger alone. They are the same values the resting copy
          // carries, so naming them would give a screen reader thirty-three ways to say `09`.
          const runUp = position < home || position >= home + count;

          return (
            <WheelRow
              key={position}
              offset={offset}
              position={position}
              label={label}
              text={option.label}
              value={option.value}
              selected={!runUp && option.value === value}
              runUp={runUp}
              align={align}
              onPick={pick}
            />
          );
        })}
      </Animated.ScrollView>

      {/* The band is drawn over the list and takes no touches: the rows underneath are still the
          buttons. It is the whole affordance — without it a wheel is a list that happens to have
          stopped somewhere — and it is drawn in the cord, because what it marks is a selection,
          which is the cord's job everywhere else in the product. */}
      <View style={styles.band}>
        <View style={[styles.bandRule, { backgroundColor: colour.text }]} />
        <View style={[styles.bandRule, { backgroundColor: colour.text }]} />
      </View>

      {/* And the ends are masked back into the sheet, so the list runs out of light rather than
          stopping at an edge. Drawn per column so the gap between two columns stays paper. */}
      <View
        style={[styles.mask, styles.maskTop, wash(colour.surface, transparent(colour.surface))]}
      />
      <View
        style={[styles.mask, styles.maskBottom, wash(transparent(colour.surface), colour.surface)]}
      />
    </View>
  );

  function commit(y: number) {
    spun.current = null;
    const at = indexAtOffset(y, rows.length);
    if (rows[at] === undefined) return;
    // A coast that came to rest between rows glides the nearest one into the band first (#829);
    // the glide's own scroll settles it again, on the row, and brings it here a second time.
    if (Math.abs(y - offsetForIndex(at)) > 0.5) {
      scroller.current?.scrollTo({ y: offsetForIndex(at), animated: true });
      return;
    }
    // Back to the resting copy, so the next spin has its run-up again. Within that copy the snap
    // is the short animated one it always was; a spin that crossed into the run-up is put back
    // with no animation, because the rows there are these rows and the jump cannot be seen —
    // where animating it would be a two-thousand-dp flight past everything. A row the form did
    // not take (a time a DST gap skips comes back an hour on) rests on what the form holds.
    const rest = rows[at].value === value ? home + (at % count) : index;
    scroller.current?.scrollTo({ y: offsetForIndex(rest), animated: rest === at });
  }
}

interface WheelRowProps {
  offset: Animated.Value;
  position: number;
  /** The column's accessible name. */
  label: string;
  text: string;
  value: number;
  selected: boolean;
  runUp: boolean;
  align: 'start' | 'center' | 'end';
  onPick: (value: number) => void;
}

/**
 * One row, re-rendered only when its own selection changes: a spin reports every row it passes,
 * and rebuilding a column's hundred-odd rows and their fades for each was a stutter on Android.
 */
const WheelRow = memo(function WheelRow({
  offset,
  position,
  label,
  text,
  value,
  selected,
  runUp,
  align,
  onPick,
}: WheelRowProps) {
  // Distance from the band, in scroll offsets: the row is centred when the wheel rests on its own
  // index, and falls away either side of that.
  const fade = useMemo(() => {
    const rest = offsetForIndex(position);
    const range = {
      inputRange: [rest - FADE_DISTANCE, rest, rest + FADE_DISTANCE],
      extrapolate: 'clamp' as const,
    };
    return {
      opacity: offset.interpolate({
        ...range,
        outputRange: [WHEEL_EDGE_OPACITY, 1, WHEEL_EDGE_OPACITY],
      }),
      transform: [
        { scale: offset.interpolate({ ...range, outputRange: [EDGE_SCALE, 1, EDGE_SCALE] }) },
      ],
    };
  }, [offset, position]);

  return (
    <Animated.View style={fade}>
      <Pressable
        {...(runUp ? HIDDEN_ROW : namedRow(label, text, selected))}
        onPress={() => onPick(value)}
        style={[styles.item, ALIGNMENT[align]]}
      >
        <Text variant={selected ? 'heading' : 'body'} numeric numberOfLines={1}>
          {text}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

/** A row the wheel can be asked for by name. */
function namedRow(label: string, text: string, selected: boolean) {
  return {
    accessibilityRole: 'button' as const,
    accessibilityLabel: `${label}, ${text}`,
    accessibilityState: { selected },
    'aria-selected': selected,
  };
}

/** A run-up row: still under the finger, reachable by nothing else. */
const HIDDEN_ROW = {
  'aria-hidden': true,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const,
};

/** `#RRGGBB` at zero alpha — the far end of a mask, in the same colour so it cannot tint. */
function transparent(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0)`;
}

function clearSettle(settle: { current: ReturnType<typeof setTimeout> | null }) {
  if (settle.current !== null) clearTimeout(settle.current);
  settle.current = null;
}

export interface WheelSeparatorProps {
  /** What joins the two columns. A colon, on the one control that has two. */
  label: string;
}

/**
 * The fixed mark between two columns of one value.
 *
 * Set on the band's own line and never moved: an hour spinning past a still colon is a clock,
 * and two columns with a gap between them is a pair of lists. It is `aria-hidden` and reachable
 * by nothing — the rows either side carry their own names (`Start time hour, 09`), and a reader
 * meeting a lone `:` between two lists would be told less than it already knows.
 */
export function WheelSeparator({ label }: WheelSeparatorProps) {
  return (
    <View aria-hidden style={styles.separator}>
      <Text variant="heading" numeric>
        {label}
      </Text>
    </View>
  );
}

export interface WheelGroupProps {
  /** The columns, in the order they are read. */
  children: ReactNode;
}

/**
 * The columns of one picker, side by side under a single selection band.
 *
 * The band belongs to the group rather than to a column, because it reads as one band across the
 * whole control — three columns each drawing their own would break at every seam. The group sits
 * on the sheet's own paper inside a hairline: a filled slab reads as a disabled panel, which is
 * the wrong thing for the one control on the row that is asking to be moved.
 */
export function WheelGroup({ children }: WheelGroupProps) {
  const colour = useColour();

  return (
    <View style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}>
      {children}
    </View>
  );
}

const ALIGNMENT = StyleSheet.create({
  // `start`/`end` are the two halves of one reading, so they close up against the separator
  // between them rather than each centring in half the control: at `spacing.md` a 390dp phone
  // put an hour and its own minute far enough apart to read as two numbers.
  start: { alignItems: 'flex-start', paddingLeft: spacing.xs },
  center: { alignItems: 'center' },
  end: { alignItems: 'flex-end', paddingRight: spacing.xs },
});

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    height: WHEEL_HEIGHT,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  column: { flex: 1, minWidth: 0 },
  // Centring on the group centres it on the band: `WHEEL_PADDING` is exactly the head-room that
  // puts the middle row in the middle, so the band's centre and the group's are the same line.
  separator: { justifyContent: 'center' },
  list: { paddingVertical: WHEEL_PADDING },
  item: { height: WHEEL_ITEM_HEIGHT, justifyContent: 'center' },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: WHEEL_PADDING,
    height: WHEEL_ITEM_HEIGHT,
    justifyContent: 'space-between',
    // The rows under the band are the buttons; the band is a mark, and takes no touches.
    pointerEvents: 'none',
  },
  bandRule: { height: 1 },
  mask: { position: 'absolute', left: 0, right: 0, height: MASK_HEIGHT, pointerEvents: 'none' },
  maskTop: { top: 0 },
  maskBottom: { bottom: 0 },
});
