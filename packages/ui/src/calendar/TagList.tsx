import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceMark } from '../components/ChoiceMark';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';
import { normaliseTags, tagsIn } from './tags';

export interface TagListProps {
  /** The accessible name prefixed onto every row: `Tags, Exam`. */
  label: string;
  /** The tags on the event. */
  value: readonly string[];
  /** The tags the calendar already uses, offered whether or not this event has them. */
  known: readonly string[];
  onChange: (tags: string[]) => void;
}

/**
 * The names an event is filed under (FR-13, ADR-010).
 *
 * **`AlertList`'s construction, because tags are a set too**: 44dp rows that are every one a
 * checkbox wearing `ChoiceMark`'s square (#350), `None` as the list's zero closed off with the rod. The
 * rows are **the tags this calendar already uses** as well as this event's, so filing a second
 * paper under "Exam" is a press rather than a retyping that might come out "Exams" — the drift
 * that makes tags useless in search.
 *
 * **A new one is typed into the field above the list**, and added when the field is committed —
 * return, or leaving it, which `Done` does — so there is no Add button to find. It is tidied the
 * way every tag is (`normaliseTags`), and a second spelling of a tag the event has is not added.
 * The field is above the list rather than below it, so the one way to make a tag that is not there
 * yet is the first thing under the row, however many tags there are.
 */
export function TagList({ label, value, known, onChange }: TagListProps) {
  const colour = useColour();
  const [typed, setTyped] = useState('');
  const rows = tagsIn([{ tags: known }, { tags: value }]);
  const has = (tag: string) => value.some((it) => it.toLowerCase() === tag.toLowerCase());
  const none = value.length === 0;

  const add = () => {
    const next = normaliseTags([...value, typed]);
    setTyped('');
    if (next.length !== value.length) onChange(next);
  };

  return (
    <>
      <TextField
        label="New tag"
        value={typed}
        onChange={setTyped}
        onCommit={add}
        placeholder="Add a tag"
      />
      <View style={[styles.group, { borderColor: colour.border }]}>
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={none}
          accessibilityLabel={label + ', None'}
          onPress={() => {
            if (!none) onChange([]);
          }}
          style={({ pressed }) => [
            styles.row,
            styles.none,
            { borderBottomColor: colour.borderStrong },
            pressed && { backgroundColor: colour.surfaceMuted },
          ]}
        >
          <ChoiceMark kind="many" chosen={none} />
          <Text variant="body" numberOfLines={1} style={[styles.text, none && styles.chosen]}>
            None
          </Text>
        </Pressable>

        {rows.map((tag, index) => {
          const chosen = has(tag);
          return (
            <Pressable
              key={tag}
              accessibilityRole="checkbox"
              aria-checked={chosen}
              accessibilityLabel={label + ', ' + tag}
              onPress={() =>
                onChange(
                  chosen
                    ? value.filter((it) => it.toLowerCase() !== tag.toLowerCase())
                    : normaliseTags([...value, tag]),
                )
              }
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                pressed && { backgroundColor: colour.surfaceMuted },
              ]}
            >
              {/* The person's own words, so never caps (The Caps Names Things Rule). */}
              <ChoiceMark kind="many" chosen={chosen} />
              <Text variant="body" numberOfLines={1} style={[styles.text, chosen && styles.chosen]}>
                {tag}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  // `AlertList`'s group, a step below the field. It grows the form rather than scrolling inside
  // it (#350).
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
  text: { flexShrink: 1 },
  none: { borderBottomWidth: 2 },
  chosen: { fontWeight: '700' },
});
