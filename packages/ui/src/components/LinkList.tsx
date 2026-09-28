import { Pressable, StyleSheet, View } from 'react-native';
import { Chevron } from './Button';
import { Text } from './Text';
import { useColour } from '../theme';
import { radius, spacing } from '../tokens';

export interface LinkListItem {
  /** The place, in ordinary case: `Calendar`. It is what the row is called, not a caps label. */
  label: string;
  /** Where that place stands right now: `Monday · 09:00 – 17:00`. */
  reading: string;
  onPress: () => void;
  /** Identifies the row when labels can repeat — two sessions may share a name (#362). */
  key?: string;
  /**
   * What is wrong with the thing the row leads to, in a sentence (#362): a Schedule Job check's
   * conflict on its session or room. Drawn in `danger` under the reading and spoken with it, so
   * the ink is never the only channel.
   */
  problem?: string;
}

export interface LinkListProps {
  /** The accessible name of the list as a whole. */
  label: string;
  items: readonly LinkListItem[];
}

/**
 * A list of places to go: Settings' index, and a Schedule Job's sessions and rooms (#362).
 *
 * **It has to look like somewhere to press into, and the first index did not** (owner,
 * 2026-09-16). It set each section as a `Field` — a caps name over a reading in the cord — which is
 * exactly how a *value you change* reads in this world, so four rows that each open a screen looked
 * like four settings nobody could find the control for. So a row here is built the way a way in is
 * built on a phone:
 *
 * - **The whole row is one target**, at least 64dp, and it takes the slack ground under a finger.
 * - **The place is named in `heading`**, the scale's section step, with its state beneath it in
 *   muted body — the state is information, not a control, so it is not in the cord.
 * - **A drawn arm points on**, the pager's own chevron. This world carries no destination on a
 *   glyph; an arm is direction, not destination, which is the exception the pager already made,
 *   and "further in" is a direction.
 * - **The rows stand on one raised plate**, `surface` inside a hairline at `radius.md` — the
 *   construction `AlertList` uses for a set of pressable rows, divided inside by hairlines. One
 *   plate for the set, not a card per row: a grid of cards is the barcode this world avoids.
 */
export function LinkList({ label, items }: LinkListProps) {
  const colour = useColour();

  return (
    <View
      accessibilityLabel={label}
      style={[styles.plate, { backgroundColor: colour.surface, borderColor: colour.border }]}
    >
      {items.map((item, index) => (
        <Pressable
          key={item.key ?? item.label}
          accessibilityRole="button"
          accessibilityLabel={[item.label, item.reading, item.problem].filter(Boolean).join(', ')}
          onPress={item.onPress}
          style={({ pressed }) => [
            styles.row,
            index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          <View style={styles.text}>
            <Text variant="heading">{item.label}</Text>
            <Text variant="body" tone="muted" numeric>
              {item.reading}
            </Text>
            {item.problem === undefined ? null : (
              <Text variant="body" tone="danger">
                {item.problem}
              </Text>
            )}
          </View>
          <View style={styles.arm}>
            <Chevron direction="next" ink={colour.textMuted} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + spacing.xs,
    paddingHorizontal: spacing.md,
  },
  // The words take the room and wrap under Dynamic Type; the arm keeps its place at the end.
  text: { flex: 1, gap: 2 },
  // A fixed box for the arm, so every row's chevron stands on the same vertical.
  arm: { width: 16, alignItems: 'center', justifyContent: 'center' },
});
