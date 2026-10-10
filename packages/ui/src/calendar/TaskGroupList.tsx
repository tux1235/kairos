import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { ChoiceMark } from '../components/ChoiceMark';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { orderGroups } from './tasks';
import type { NamedTaskGroup } from './tasks';

export interface TaskGroupListProps {
  /** The accessible name prefixed onto every row: `Group, Work`. */
  label: string;
  groups: readonly NamedTaskGroup[];
  /** The group chosen, or `null` for none. */
  groupId: string | null;
  /** A group typed here that is made when the task is saved. */
  newGroup: string | null;
  onChange: (choice: { id: string } | { name: string } | null) => void;
  /**
   * What is typed in the new group's field and not yet made, as it is typed: the sheet makes it on
   * Save, so a name is never lost to a Save pressed before the field was left (#591).
   */
  onTyped?: (text: string) => void;
}

/**
 * Which group a task is in (#537, ADR-028), opened under the task sheet's Group row.
 *
 * **`TagList`'s construction, as a single choice**: the field to make a new one above the list,
 * `None` as the list's zero closed off with the rod, then the person's groups in their order, each
 * a 44dp row wearing `ChoiceMark`'s ring. A task is in one group at most, so these are radios.
 *
 * **A typed group is chosen at once and made only when the task is saved**, so it is drawn as a
 * row like the others, chosen, at the end. A name a group already has picks that group instead
 * (`setTaskGroup`), so a second `Work` is never made by typing.
 *
 * **A typed name is made by `Make`** beside the field, or by leaving it, or by the sheet's Save
 * (owner, 2026-10-10, #591): before, it was made only when the field was left, and a Save pressed
 * straight from it lost the name.
 */
export function TaskGroupList({
  label,
  groups,
  groupId,
  newGroup,
  onChange,
  onTyped,
}: TaskGroupListProps) {
  const colour = useColour();
  const [typed, setTyped] = useState('');
  const none = groupId === null && newGroup === null;
  const rows: { key: string; name: string; chosen: boolean; choose: () => void }[] = [
    ...orderGroups(groups).map((group) => ({
      key: group.id,
      name: group.name,
      chosen: group.id === groupId,
      choose: () => onChange({ id: group.id }),
    })),
    ...(newGroup === null
      ? []
      : [{ key: 'new', name: newGroup, chosen: true, choose: () => undefined }]),
  ];

  const type = (text: string) => {
    setTyped(text);
    onTyped?.(text);
  };
  const add = () => {
    const name = typed.trim();
    type('');
    if (name !== '') onChange({ name });
  };

  return (
    <>
      <View style={styles.make}>
        <TextField
          label="Make a group"
          value={typed}
          onChange={type}
          onCommit={add}
          placeholder="Make a group"
        />
        <Button label="Make" variant="quiet" disabled={typed.trim() === ''} onPress={add} />
      </View>
      <View accessibilityRole="radiogroup" style={[styles.group, { borderColor: colour.border }]}>
        <Pressable
          accessibilityRole="radio"
          aria-checked={none}
          accessibilityLabel={label + ', None'}
          onPress={() => {
            if (!none) onChange(null);
          }}
          style={({ pressed }) => [
            styles.row,
            styles.none,
            { borderBottomColor: colour.borderStrong },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          <ChoiceMark kind="one" chosen={none} />
          <Text variant="body" numberOfLines={1} style={[styles.text, none && styles.chosen]}>
            None
          </Text>
        </Pressable>

        {rows.map((row, index) => (
          <Pressable
            key={row.key}
            accessibilityRole="radio"
            aria-checked={row.chosen}
            accessibilityLabel={label + ', ' + row.name}
            onPress={() => {
              if (!row.chosen) row.choose();
            }}
            style={({ pressed }) => [
              styles.row,
              index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
              pressed && { backgroundColor: colour.surfaceMuted },
            ]}
          >
            {/* The person's own words, so never caps (The Caps Names Things Rule). */}
            <ChoiceMark kind="one" chosen={row.chosen} />
            <Text
              variant="body"
              numberOfLines={1}
              style={[styles.text, row.chosen && styles.chosen]}
            >
              {row.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  // The field takes the row, and `Make` sits at its end, level with it.
  make: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // `TagList`'s group: hairline rows straight on the paper, a rule above and below the set.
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
  text: { flexShrink: 1 },
  none: { borderBottomWidth: 2 },
  chosen: { fontWeight: '700' },
});
