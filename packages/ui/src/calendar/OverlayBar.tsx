import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { MIN_TARGET, inkFor, radius, spacing } from '../tokens';
import { OverlayMark } from './OverlayMark';
import type { Overlay } from './overlays';

/** An overlay as the board's row offers it: whether it is drawn, and whether its feed is failing. */
export interface OverlayToggle extends Overlay {
  shown: boolean;
  /** Its last refresh failed, so what is drawn may be out of date (#160). */
  failed?: boolean;
}

export interface OverlayBarProps {
  /** In the order the lanes take (`compareOverlays`). Empty draws nothing at all. */
  overlays: readonly OverlayToggle[];
  /** Show or hide one. The same `visible` the Settings switch writes, so the two always agree. */
  onToggle: (id: string, shown: boolean) => void;
}

/**
 * The board's row of overlays (D-3, #470): one chip each, pressed to show or hide it in place.
 *
 * **Absent when there are none**, like the Settings group it mirrors: a row about a feature the
 * person has not used would be furniture. **It wraps rather than scrolls** — an overlay scrolled
 * out of sight is one nobody can find to turn back on (Principle 3).
 *
 * Each chip is the overlay's rod and its name. **Shown** is the rod filled, the name in ink, on the
 * raised surface; **hidden** is the rod as a ring and the name in muted ink, on slack's ground —
 * a member carrying nothing. Filled against hollow is the difference, so it holds in greyscale
 * (NFR-6), and a reader hears a switch, `Show Gimnazija`, on or off: the Settings switch's own
 * words, because it is the same setting.
 *
 * The chip's target is the target floor tall and its drawing is not (The Target Is Not The
 * Drawing Rule); wrapped lines touch without overlapping, so no touch lands between two.
 */
export function OverlayBar({ overlays, onToggle }: OverlayBarProps) {
  const { colour, scheme } = useTheme();
  if (overlays.length === 0) return null;

  return (
    <View style={styles.row}>
      {overlays.map((overlay) => (
        <Pressable
          key={overlay.id}
          accessibilityRole="switch"
          accessibilityLabel={`Show ${overlay.name}`}
          // `aria-checked` as well, for the reason `Switch` gives: the web drops the state's.
          aria-checked={overlay.shown}
          accessibilityState={{ checked: overlay.shown }}
          accessibilityHint={
            overlay.failed ? 'Didn’t refresh. Showing what it last had.' : undefined
          }
          onPress={() => onToggle(overlay.id, !overlay.shown)}
          style={styles.target}
        >
          {({ pressed }) => (
            <View
              style={[
                styles.chip,
                // A die-cut pill: key-ink outline while it is laid over the board, a dashed faint one
                // while it is not, so shown and hidden differ in line as well as in the mark.
                {
                  borderColor: overlay.shown ? colour.outline : colour.textFaint,
                  borderStyle: overlay.shown ? 'solid' : 'dashed',
                  backgroundColor: pressed ? colour.surfaceMuted : 'transparent',
                },
              ]}
            >
              <OverlayMark colour={inkFor(overlay.colour, scheme)} hollow={!overlay.shown} />
              <Text
                variant="label"
                tone={overlay.shown ? 'default' : 'muted'}
                numberOfLines={1}
                style={styles.name}
              >
                {overlay.name}
              </Text>
              {/* The feed's failure in words, where Settings says it too: the lane may be stale,
                  and a person reading a timetable off it should know before they trust it. */}
              {overlay.failed ? (
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  Didn’t refresh
                </Text>
              ) : null}
            </View>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Wrapped lines touch: each target is the floor tall, so a gap would be a dead strip between them.
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xs },
  target: { minHeight: MIN_TARGET, justifyContent: 'center', maxWidth: '100%' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: MIN_TARGET - spacing.md,
    paddingHorizontal: spacing.sm + spacing.xs / 2,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  name: { flexShrink: 1 },
});
