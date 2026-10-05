import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';
import { Text } from '../components/Text';
import { spacing, typography } from '../tokens';

export interface MastheadProps {
  /** The page's name, printed large: `October`, `Tasks`. */
  title: string;
  /** Beside it, in the spot pink: the year, a count. */
  kicker?: string;
  /** What a reader hears for the two together, when they read differently: `October 2026`. */
  accessibilityLabel?: string;
  /** At the trailing edge: the pager's arrows, a `+`. */
  actions?: ReactNode;
  /**
   * Pressing the name goes back to today, as the poster numeral does on the day views. Absent
   * when the page is already today's, or has no today (Tasks).
   */
  onToday?: () => void;
  /**
   * The controls on a row of their own above the name, rather than beside it (owner, 2026-10-06):
   * the month's four (Search, layers and the two arrows) leave a 390dp phone no room for its
   * name at display size beside them.
   */
  actionsAbove?: boolean;
}

/** Between the name and its kicker, and the words and the controls. */
const GAP = 10;

/** The smallest the name is set when it has to give way, as a share of the display size. */
const MIN_SCALE = 0.55;

/**
 * A page's masthead, as the Month and Tasks comps print it (#507): its name in the heaviest cut
 * at display size, a kicker beside it in the spot pink, and the page's own controls at the
 * trailing edge.
 *
 * Where the controls are many, they take a row of their own above the name (`actionsAbove`), so
 * the name keeps its full size. **A name still too long gives way** rather than being cut: its
 * natural width is measured and it is set smaller by exactly as much as its room needs
 * (`September` on a 320dp phone). It never drops below `MIN_SCALE`; past that it is clipped.
 */
export function Masthead({
  title,
  kicker,
  accessibilityLabel,
  actions,
  onToday,
  actionsAbove = false,
}: MastheadProps) {
  const [natural, setNatural] = useState(0);
  const [area, setArea] = useState(0);
  const [kickerWidth, setKickerWidth] = useState(0);
  // What the name may take: the words' area less the kicker and the gap before it.
  const room = area - (kicker === undefined ? 0 : kickerWidth + GAP);
  const scale = natural > 0 && area > 0 ? Math.max(MIN_SCALE, Math.min(1, room / natural)) : 1;
  const size = typography.display.fontSize * scale;

  return (
    <View style={styles.masthead}>
      {actionsAbove && actions !== undefined ? <View style={styles.above}>{actions}</View> : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole={onToday === undefined ? 'header' : 'button'}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={onToday === undefined ? undefined : 'Goes back to today'}
          disabled={onToday === undefined}
          onPress={onToday}
          testID="today"
          style={styles.words}
          onLayout={(event) => setArea(event.nativeEvent.layout.width)}
        >
          {/* Clipped, not ellipsised: the name is laid out at its natural width inside, which is
              what is measured, and set smaller until that width fits. */}
          <View style={styles.titleRoom}>
            <Text
              variant="display"
              onLayout={(event) => setNatural(event.nativeEvent.layout.width / scale)}
              style={[
                styles.title,
                {
                  fontSize: size,
                  lineHeight: Math.round(54 * scale),
                  letterSpacing: typography.display.letterSpacing * scale,
                },
              ]}
            >
              {title}
            </Text>
          </View>
          {kicker === undefined ? null : (
            <Text
              variant="title"
              tone="accent"
              numeric
              numberOfLines={1}
              style={styles.kicker}
              onLayout={(event) => setKickerWidth(event.nativeEvent.layout.width)}
            >
              {kicker}
            </Text>
          )}
        </Pressable>
        {actionsAbove || actions === undefined ? null : (
          <View style={styles.actions}>{actions}</View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: { paddingTop: spacing.xs, paddingHorizontal: spacing.md },
  above: { flexDirection: 'row', justifyContent: 'flex-end', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  words: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP, flex: 1, minWidth: 0 },
  titleRoom: { flexShrink: 1, minWidth: 0, overflow: 'hidden', flexDirection: 'row' },
  title: { flexShrink: 0 },
  kicker: { fontSize: 20, letterSpacing: -0.5, paddingBottom: 6, flexShrink: 0 },
  actions: { flexDirection: 'row', flexShrink: 0, alignSelf: 'flex-start', marginTop: 6 },
});
