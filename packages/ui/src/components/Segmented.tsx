import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { duration, MIN_TARGET, radius, spacing, wash } from '../tokens';

/**
 * The rule around the group — and the reason the indicator has to subtract it.
 *
 * `onLayout` reports the **border box**, and the indicator is positioned inside the border, so a
 * cell measured as `width / options.length` is one border wider than the cell it is meant to
 * cover and starts one border further along for every segment past the first. At three segments
 * the live cell's fill overhung the next one by 2dp — enough that WEEK visibly bled into MONTH,
 * which is exactly where a person looks to check which view they are in.
 */
const GROUP_BORDER = 1;

/**
 * One cell's width, from the group's own measured box.
 *
 * Exported because it is the whole of the arithmetic and jsdom cannot reach the rest of it:
 * `onLayout` is a `ResizeObserver` on the web target, which does not exist in the test
 * environment, so the indicator is never measured and never drawn there. Same seam as
 * `wheel-geometry.ts` — the sum is asserted where it can be, and the drawing is the device pass.
 */
export function segmentWidth(groupWidth: number, count: number): number {
  return (groupWidth - 2 * GROUP_BORDER) / count;
}

/**
 * The value a cell carries.
 *
 * A number as well as a string, because some of what this control chooses is genuinely numeric —
 * the first day of the week is `0` or `1` everywhere else in the product, and making the one
 * control that sets it speak in `'sunday'` would put a second vocabulary between the setting and
 * the grid it feeds. Nothing here needs a string: React takes a number as a key, and selection
 * is compared, not concatenated.
 */
export type SegmentedValue = string | number;

export interface SegmentedOption<T extends SegmentedValue> {
  value: T;
  label: string;
  /** What a reader hears, when the label alone does not say it (`1` → `Schedule 1`). */
  accessibilityLabel?: string;
}

export interface SegmentedProps<T extends SegmentedValue> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Announced as the group's purpose, e.g. "Calendar view". */
  label: string;
}

/**
 * One connected control, the way a station board offers its few destinations: a ruled box divided
 * into cells, the live cell drawn as the loaded member.
 *
 * The indicator **slides** between cells rather than cutting, which is the whole difference
 * between a control that feels mechanical and one that feels like a switch being thrown. It is
 * the only place in the product where a fill is animated, and it moves in `duration.base`.
 *
 * Selection is carried by the fill *and* by the label's weight and `aria-selected`, never by
 * colour alone (NFR-6).
 */
export function Segmented<T extends SegmentedValue>({
  options,
  value,
  onChange,
  label,
}: SegmentedProps<T>) {
  const colour = useColour();
  const [cellWidth, setCellWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const offset = useRef(new Animated.Value(0)).current;
  const settled = useRef(false);

  useEffect(() => {
    // Nothing can be placed before the control has been measured: `onLayout` is what supplies
    // `cellWidth`, and it arrives a paint after the first render.
    if (cellWidth === 0) return;

    const target = index * cellWidth;
    // The first *measured* paint places the indicator; only later changes are worth animating,
    // or the control slides in from the left every time the screen mounts.
    //
    // The guard is on the measurement, not merely on the first effect run. It used to be spent
    // on the render where `cellWidth` was still 0 — so the placing branch set the indicator to
    // 0, and the real placement became an animation instead. Any board that opened on a segment
    // other than the first then left its indicator under the first one, which put the live
    // cell's ink on an unlit ground and made that label invisible.
    if (!settled.current) {
      settled.current = true;
      offset.setValue(target);
      return;
    }
    Animated.timing(offset, {
      toValue: target,
      duration: duration.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [index, cellWidth, offset]);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[styles.group, { borderColor: colour.border, backgroundColor: colour.surface }]}
      onLayout={(event) =>
        setCellWidth(segmentWidth(event.nativeEvent.layout.width, options.length))
      }
    >
      {cellWidth > 0 ? (
        <Animated.View
          // Decorative: the selected cell already announces itself through `aria-selected`.
          aria-hidden
          style={[
            styles.indicator,
            {
              width: cellWidth,
              backgroundColor: colour.field,
              ...wash(colour.field, colour.fieldLift),
              transform: [{ translateX: offset }],
            },
          ]}
        />
      ) : null}

      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.accessibilityLabel}
            // `aria-selected` rather than `accessibilityState`: `react-native-web` maps the
            // `disabled` state but silently drops `selected`, which would leave the live view
            // unannounced on the target most likely to be read with a screen reader.
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.cell,
              // A ruled box divided into cells: the rule between them is what makes the
              // indicator read as sliding inside a container rather than cutting a pill.
              index > 0 && { borderLeftWidth: 1, borderLeftColor: colour.border },
              pressed && !selected && { backgroundColor: colour.surfaceMuted },
              pressed && selected && { backgroundColor: colour.fieldPressed },
            ]}
          >
            <Text variant="label" tone={selected ? 'onField' : 'muted'} caps numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    borderWidth: GROUP_BORDER,
    // End caps, like every other pressable member. The group is one bar with the live segment
    // loaded inside it; `overflow: 'hidden'` is what lets the indicator take the cap's shape at
    // either end without a second radius to keep in step.
    borderRadius: radius.pill,
    overflow: 'hidden',
    minHeight: MIN_TARGET,
  },
  indicator: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  cell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
