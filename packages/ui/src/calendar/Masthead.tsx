import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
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
   * The controls on a row of their own above the name when they don't fit beside it (owner,
   * 2026-10-06): the month's five (Search, layers, the radar and the two arrows) leave a 390dp
   * phone no room for its name at display size beside them. Where the name at full size, its
   * kicker and the controls fit the width (a computer's window), they sit beside it, level with
   * its top, as on the day views (#563).
   */
  actionsAbove?: boolean;
}

/** Between the name and its kicker, and the words and the controls. */
const GAP = 10;

/** The smallest the name is set when it has to give way, as a share of the display size. */
const MIN_SCALE = 0.55;

/**
 * How the name fits its room, from its natural width at display size: the scale it is set at,
 * and whether it wraps. It gives way down to `MIN_SCALE`; a name still too long there (a job's
 * name on the availability page, #468) wraps onto more lines at that size rather than being cut.
 * Before anything is measured it is set whole.
 */
export function mastheadFit(natural: number, room: number): { scale: number; wraps: boolean } {
  if (natural <= 0 || room <= 0) return { scale: 1, wraps: false };
  const scale = room / natural;
  return scale < MIN_SCALE
    ? { scale: MIN_SCALE, wraps: true }
    : { scale: Math.min(1, scale), wraps: false };
}

/**
 * Whether the controls fit beside the name (#563): the name at its natural, full-size width, its
 * kicker and the gaps, and the controls, inside the masthead's content width. Not before all of it
 * is measured, so a phone never draws them beside the name first.
 */
export function mastheadControlsBeside(
  natural: number,
  kicker: number | null,
  controls: number,
  content: number,
): boolean {
  if (natural <= 0 || controls <= 0 || content <= 0) return false;
  return natural + (kicker === null ? 0 : kicker + GAP) + GAP + controls <= content;
}

/**
 * A page's masthead, as the Month and Tasks comps print it (#507): its name in the heaviest cut
 * at display size, a kicker beside it in the spot pink, and the page's own controls at the
 * trailing edge.
 *
 * Where the controls are many, they take a row of their own above the name when they don't fit
 * beside it (`actionsAbove`), so the name keeps its full size. **A name still too long gives way** rather than being cut: its
 * natural width is measured and it is set smaller by exactly as much as its room needs
 * (`September` on a 320dp phone). It never drops below `MIN_SCALE`; past that it wraps.
 */
export function Masthead({
  title,
  kicker,
  accessibilityLabel,
  actions,
  onToday,
  actionsAbove = false,
}: MastheadProps) {
  // The name's natural width, kept with the name it was measured for: a new name is set whole
  // and measured again. It is measured only while the name sits on one line.
  const [measured, setMeasured] = useState({ title, width: 0 });
  const [area, setArea] = useState(0);
  const [kickerWidth, setKickerWidth] = useState(0);
  // The masthead's own width and the controls', for whether they fit beside the name.
  const [width, setWidth] = useState(0);
  const [actionsWidth, setActionsWidth] = useState(0);
  // What the name may take: the words' area less the kicker and the gap before it.
  const room = area - (kicker === undefined ? 0 : kickerWidth + GAP);
  const natural = measured.title === title ? measured.width : 0;
  const { scale, wraps } = mastheadFit(natural, room);
  const size = typography.display.fontSize * scale;
  const above =
    actionsAbove &&
    !mastheadControlsBeside(
      natural,
      kicker === undefined ? null : kickerWidth,
      actionsWidth,
      width - 2 * spacing.md,
    );
  const onActionsLayout = (event: LayoutChangeEvent) =>
    setActionsWidth(event.nativeEvent.layout.width);

  return (
    <View style={styles.masthead} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {above && actions !== undefined ? (
        <View style={styles.above} onLayout={onActionsLayout}>
          {actions}
        </View>
      ) : null}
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
          {/* On one line the name is laid out at its natural width inside, which is what is
              measured, and set smaller until that width fits. Wrapped, it takes the room's width,
              with the display token's looser leading between its lines. */}
          <View style={styles.titleRoom}>
            <Text
              variant="display"
              onLayout={(event) => {
                if (!wraps) setMeasured({ title, width: event.nativeEvent.layout.width / scale });
              }}
              style={[
                wraps ? styles.titleWrapped : styles.title,
                {
                  fontSize: size,
                  lineHeight: Math.round((wraps ? typography.display.lineHeight : 54) * scale),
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
        {above || actions === undefined ? null : (
          <View style={styles.actions} onLayout={onActionsLayout}>
            {actions}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: { paddingTop: spacing.xs, paddingHorizontal: spacing.md },
  // Shrink-wrapped at the trailing edge, so its width is the controls' own, as beside the name.
  above: { flexDirection: 'row', alignSelf: 'flex-end', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  words: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP, flex: 1, minWidth: 0 },
  titleRoom: { flexShrink: 1, minWidth: 0, overflow: 'hidden', flexDirection: 'row' },
  title: { flexShrink: 0 },
  titleWrapped: { flexShrink: 1, minWidth: 0 },
  kicker: { fontSize: 20, letterSpacing: -0.5, paddingBottom: 6, flexShrink: 0 },
  actions: { flexDirection: 'row', gap: 2, flexShrink: 0, alignSelf: 'flex-start', marginTop: 6 },
});
