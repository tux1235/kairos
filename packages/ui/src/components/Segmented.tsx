import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useColour } from '../theme';
import { MIN_TARGET, radius } from '../tokens';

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

/** The drawn pill's height, as the comps' view pills: smaller than its touch target. */
const PILL_HEIGHT = 30;

/**
 * A few choices as a row of die-cut pills, the comps' view switcher: each one cut as a 1.5dp key
 * outline, the live one printed solid in key ink. The cells share the row's width.
 *
 * The pill is drawn at 30dp and its target is the platform floor (The Target Is Not The Drawing
 * Rule). Selection is carried by the fill **and** `aria-selected`, never by colour alone (NFR-6).
 */
export function Segmented<T extends SegmentedValue>({
  options,
  value,
  onChange,
  label,
}: SegmentedProps<T>) {
  const colour = useColour();

  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.group}>
      {options.map((option) => {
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
            style={styles.cell}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.pill,
                  {
                    borderColor: selected ? colour.field : colour.outline,
                    backgroundColor: selected
                      ? pressed
                        ? colour.fieldPressed
                        : colour.field
                      : pressed
                        ? colour.surfaceMuted
                        : 'transparent',
                  },
                ]}
              >
                <Text
                  variant="label"
                  style={{ color: selected ? colour.onField : colour.outlineInk }}
                  numberOfLines={1}
                >
                  {option.label}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', gap: 5, minHeight: MIN_TARGET },
  cell: { flex: 1, minWidth: 0, justifyContent: 'center' },
  pill: {
    minHeight: PILL_HEIGHT,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
