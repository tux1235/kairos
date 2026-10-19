import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { LISTED_PLANS, TIER_NAME, listedPlanOf, type Tier } from './plans';

export interface PlanListProps {
  /** The caller's tier, as `GET /v1/me/entitlements` answers it; none marked while unknown. */
  tier?: Tier;
  /** Set straight under the masthead's rod: the first plan draws no hairline of its own. */
  underRule?: boolean;
}

/**
 * The plans, for Settings › Plans (#717, owner through `shape`, 2026-10-19).
 *
 * **Printed straight on the paper**, a plan to a row between hairlines, as Settings' own lists
 * are: the name in `heading`, what it adds under it in muted body, one line each. No cards, no
 * badges and no pink, which only ever means now. The caller's plan says so at the end of its
 * row, in words.
 *
 * No prices and nothing to press yet: prices come from the stores and Stripe (#713, #714), and
 * Organisation is sold on the web alone (§9.4), so on a phone it is described and not offered.
 */
export function PlanList({ tier, underRule = false }: PlanListProps) {
  const colour = useColour();
  const yours = tier === undefined ? null : listedPlanOf(tier);

  return (
    <View accessibilityLabel="Plans" style={[styles.list, { borderBottomColor: colour.border }]}>
      {LISTED_PLANS.map(({ plan, adds }, index) => {
        const name = TIER_NAME[plan];
        const isYours = plan === yours;
        return (
          <View
            key={plan}
            accessibilityLabel={isYours ? `${name}, your plan` : undefined}
            style={[
              styles.row,
              { borderTopColor: underRule && index === 0 ? 'transparent' : colour.border },
            ]}
          >
            <View style={styles.head}>
              <Text variant="heading" accessibilityRole="header" style={styles.name}>
                {name}
              </Text>
              {isYours ? (
                <Text variant="body" tone="muted">
                  Your plan
                </Text>
              ) : null}
            </View>
            {adds.map((line) => (
              <Text key={line} variant="body" tone="muted">
                {line}
              </Text>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderBottomWidth: 1 },
  row: { borderTopWidth: 1, paddingVertical: spacing.sm + spacing.xs, gap: 2 },
  // The name and the caller's mark share the line; under Dynamic Type the mark wraps below.
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    paddingBottom: spacing.xs,
  },
  name: { flexShrink: 1 },
});
