import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { describeRadarItem, radarFixLabel } from './radar';
import type { RadarFix, RadarItem } from './radar';

export interface RadarSheetProps {
  visible: boolean;
  /** Soonest first, as the scan gives them. */
  items: readonly RadarItem[];
  /** How far ahead the scan looked, said when it found nothing. */
  days: number;
  onFix: (item: RadarItem, fix: RadarFix) => void;
  onDismiss: () => void;
  timeZone: string;
  locale?: string;
  bottomInset?: number;
}

/**
 * The conflict radar's list (D-5, #471), behind the header's radar button: every problem in the
 * coming weeks, soonest first, each with the fixes this phone can make.
 *
 * A row is printed straight on the paper under a hairline, as every list is: when it bites in
 * faint figures, what is wrong as a heading, the detail under it, then its fixes as quiet pills
 * that wrap. A fix names the event it changes, because a clash has two that could move. The row
 * itself is no target; only its fixes are, so one press never means two things.
 *
 * Danger is not printed here. Every row is a problem, so red on each would say nothing the
 * heading doesn't, and the board's block carries the one danger edge (The Stated, Not Amplified
 * Rule).
 */
export function RadarSheet({
  visible,
  items,
  days,
  onFix,
  onDismiss,
  timeZone,
  locale,
  bottomInset,
}: RadarSheetProps) {
  const colour = useColour();
  if (!visible) return null;

  return (
    <Sheet
      visible
      title={items.length === 0 ? 'Radar' : `Radar · ${items.length}`}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
    >
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text variant="heading">{`Nothing ahead in the next ${days} days.`}</Text>
          <Text variant="caption" tone="muted">
            The radar checks your own events for ones that overlap, and for trips there isn’t time
            to make. Travel time is set in Settings, Calendar.
          </Text>
        </View>
      ) : (
        items.map((item, index) => {
          const { when, headline, detail } = describeRadarItem(item, { timeZone, locale });
          return (
            <View
              key={item.id}
              style={[
                styles.row,
                { borderTopColor: colour.border },
                index === items.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: colour.border,
                },
              ]}
            >
              <Text variant="label" tone="faint" numeric numberOfLines={1}>
                {when}
              </Text>
              <Text variant="heading" accessibilityRole="header">
                {headline}
              </Text>
              {detail === null ? null : (
                <Text variant="caption" tone="muted">
                  {detail}
                </Text>
              )}
              {item.note === null ? null : (
                <Text variant="caption" tone="muted">
                  {item.note}
                </Text>
              )}
              {item.fixes.length === 0 ? null : (
                <View style={styles.fixes}>
                  {item.fixes.map((fix) => (
                    <Button
                      key={`${fix.kind}:${fix.eventId}`}
                      label={radarFixLabel(fix)}
                      variant="quiet"
                      onPress={() => onFix(item, fix)}
                    />
                  ))}
                </View>
              )}
            </View>
          );
        })
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  empty: { gap: spacing.sm, paddingVertical: spacing.md },
  row: { borderTopWidth: 1, paddingVertical: spacing.md, gap: spacing.xs },
  fixes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xs },
});
