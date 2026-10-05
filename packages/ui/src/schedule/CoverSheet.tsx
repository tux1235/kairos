import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { ChoiceMark } from '../components/ChoiceMark';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import type { Cover, CoverItem, CoverKind } from './RuleList';

export interface CoverSheetProps {
  visible: boolean;
  kind: CoverKind;
  /** The rule it narrows, in the list's words: the sheet's lead. */
  sentence: string;
  items: readonly CoverItem[];
  value: Cover;
  onChange: (value: Cover) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

const TITLE: Record<CoverKind, string> = { rooms: 'Rooms', people: 'People', sessions: 'Sessions' };
const ALL: Record<CoverKind, string> = {
  rooms: 'All rooms',
  people: 'Everyone',
  sessions: 'All sessions',
};
const ONE: Record<CoverKind, string> = { rooms: 'room', people: 'person', sessions: 'session' };

/** Past this many, a filter field stands over the list: 200 people is not a list to scroll. */
const FILTER_FROM = 8;

/**
 * Who or what one rule covers (#382, shaped through Impeccable with the owner, 2026-09-30).
 *
 * **One sheet for rooms, people and sessions**, because a job may have 200 people and a list that
 * long cannot open under a row. It is `TagList`'s construction: 44dp checkbox rows wearing
 * `ChoiceMark`'s square, and **all of the kind as the list's zero**, closed off with the rod.
 * Ticking one item leaves "all"; ticking "all" clears the items. Unticking the last leaves the
 * rule covering nothing, which the screen refuses before sending, so it is not prevented here.
 *
 * Each item carries what tells it apart, in muted ink: two sessions can share a name, and a
 * person's session count is how a coordinator knows which Ana. Changes apply as they are made;
 * `Done` closes.
 */
export function CoverSheet({
  visible,
  kind,
  sentence,
  items,
  value,
  onChange,
  onDismiss,
  bottomInset,
  topInset,
}: CoverSheetProps) {
  const colour = useColour();
  const [filter, setFilter] = useState('');
  const all = value === null;
  const typed = filter.trim().toLocaleLowerCase();
  const shown =
    typed === '' ? items : items.filter((item) => item.name.toLocaleLowerCase().includes(typed));

  const close = () => {
    setFilter('');
    onDismiss();
  };

  return (
    <Sheet
      visible={visible}
      title={TITLE[kind]}
      onDismiss={close}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="Done" onPress={close} />}
    >
      <Text variant="body" tone="muted" style={styles.lead}>
        {sentence}
      </Text>
      {items.length > FILTER_FROM ? (
        <TextField
          label={`Find a ${ONE[kind]}`}
          value={filter}
          onChange={setFilter}
          placeholder={`Find a ${ONE[kind]}`}
        />
      ) : null}
      <View style={[styles.group, { borderColor: colour.border }]}>
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={all}
          accessibilityState={{ checked: all }}
          accessibilityLabel={ALL[kind]}
          onPress={() => {
            if (!all) onChange(null);
          }}
          style={({ pressed }) => [
            styles.row,
            styles.all,
            { borderBottomColor: colour.borderStrong },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          <ChoiceMark kind="many" chosen={all} />
          <Text variant="body" numberOfLines={1} style={[styles.name, all && styles.chosen]}>
            {ALL[kind]}
          </Text>
        </Pressable>

        {shown.map((item, index) => {
          const chosen = value !== null && value.includes(item.key);
          return (
            <Pressable
              key={item.key}
              accessibilityRole="checkbox"
              aria-checked={chosen}
              accessibilityState={{ checked: chosen }}
              accessibilityLabel={
                item.detail === undefined ? item.name : `${item.name}, ${item.detail}`
              }
              onPress={() =>
                onChange(
                  chosen ? value.filter((key) => key !== item.key) : [...(value ?? []), item.key],
                )
              }
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                pressed && { backgroundColor: colour.surfaceMuted },
              ]}
            >
              <ChoiceMark kind="many" chosen={chosen} />
              {/* The job's own names, so never caps. */}
              <Text variant="body" numberOfLines={1} style={[styles.name, chosen && styles.chosen]}>
                {item.name}
              </Text>
              {item.detail === undefined ? null : (
                <Text variant="body" tone="muted" numeric numberOfLines={1}>
                  {item.detail}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      {items.length === 0 ? (
        <Text variant="body" tone="muted" style={styles.lead}>
          {`No ${kind} in the job yet.`}
        </Text>
      ) : shown.length === 0 ? (
        <Text variant="body" tone="muted" style={styles.lead}>
          {`No ${ONE[kind]} matches “${filter.trim()}”.`}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  // Hairline rows straight on the paper, a rule above and below the set (#507): no plate.
  group: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    marginTop: spacing.sm,
  },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  all: { borderBottomWidth: 2 },
  // The name yields to its detail, which is short and tells two alike names apart.
  name: { flex: 1 },
  chosen: { fontWeight: '700' },
});
