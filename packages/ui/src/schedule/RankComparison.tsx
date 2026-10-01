import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface RankComparisonRow {
  key: string;
  /** `Runs`, or the Try-to rule as the Rules list names it. */
  name: string;
  /** What the figures count (`people over 1`), or `null` when the figures say it themselves. */
  measure: string | null;
  /** The rule's priority as the Rules list reads it (`High`), or `null`. */
  priority: string | null;
  /** One per rank, in the switcher's order; `null` where the rank was never weighed. */
  figures: readonly (string | null)[];
  /** The figure every rank shares, said once (`15 days in all three`), or `null`. */
  same: string | null;
}

export interface RankComparisonProps {
  /** The ranks, in the switcher's order. */
  ranks: readonly number[];
  /** Which of them is shown, by position. */
  selected: number;
  rows: readonly RankComparisonRow[];
}

/**
 * Several solutions side by side (#434): under the `Segmented` of ranks, one row per measure, each
 * rank's figure set **directly under its own cell** — read across to compare one rule, down for
 * one rank. Shaped through Impeccable with the owner, 2026-10-01.
 *
 * No figure is marked best: which trade-off is worth it is the coordinator's call. The shown rank's
 * figures are in ink and the rest muted, beside the switcher's own field. A row every rank ties on
 * is said once across the width, so a tie reads as a tie rather than as three equal numbers to
 * check. Nothing here is a target; the switcher is.
 *
 * The figures row is inset by the switcher's 1dp border so its columns land under its cells.
 */
export function RankComparison({ ranks, selected, rows }: RankComparisonProps) {
  const colour = useColour();
  return (
    <View style={styles.frame}>
      {rows.map((row, index) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={readingOf(row, ranks)}
          style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: colour.border }]}
        >
          <View style={styles.head}>
            <Text variant="label" style={styles.name}>
              {row.name}
            </Text>
            {row.priority === null ? null : (
              <Text variant="label" tone="muted">
                {row.priority}
              </Text>
            )}
          </View>
          {row.measure === null ? null : (
            <Text variant="caption" tone="muted">
              {row.measure}
            </Text>
          )}
          {row.same !== null ? (
            <Text variant="body" numeric style={styles.same}>
              {row.same}
            </Text>
          ) : (
            <View style={styles.figures}>
              {row.figures.map((figure, column) => (
                <Text
                  key={ranks[column]}
                  variant="body"
                  numeric
                  tone={column === selected ? 'default' : 'muted'}
                  style={styles.figure}
                >
                  {figure ?? '–'}
                </Text>
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/** One row as a reader hears it: `Runs: schedule 1, 15 days; schedule 2, 14 days`. */
function readingOf(row: RankComparisonRow, ranks: readonly number[]): string {
  const name = [row.name, row.priority && `priority ${row.priority}`, row.measure]
    .filter(Boolean)
    .join(', ');
  const figures =
    row.same ??
    row.figures
      .map((figure, index) => `schedule ${ranks[index]}, ${figure ?? 'not weighed'}`)
      .join('; ');
  return `${name}: ${figures}`;
}

const styles = StyleSheet.create({
  // Clear of the switcher above; the rows are divided by hairlines, and How it went closes them.
  frame: { paddingTop: spacing.sm },
  row: { paddingVertical: spacing.sm, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // The rule's name wraps under Dynamic Type; its priority keeps its word.
  name: { flex: 1 },
  // The switcher's 1dp border, so each column sits under its cell.
  figures: { flexDirection: 'row', paddingHorizontal: 1 },
  figure: { flex: 1, minWidth: 0, textAlign: 'center' },
  same: { textAlign: 'center' },
});
