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
import type { CoverItem } from './RuleList';

export interface AnswerMatchSheetProps {
  visible: boolean;
  /** The name the answer came with, as its sender typed it. */
  label: string;
  /** Where it came from: the link's grid, or a Kairos user's shared calendars. */
  via: 'link' | 'calendar';
  /** Everyone in the job, keyed as the screen keeps a match: by name. */
  people: readonly CoverItem[];
  /** Who it is matched to now: a person's key, `null` for nobody in the job, or not yet said. */
  value: string | null | undefined;
  onChoose: (person: string | null) => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/** Past this many, a filter field stands over the list, as on `CoverSheet`. */
const FILTER_FROM = 8;

/**
 * Whose an availability answer is (#469, D-2; owner, through Impeccable `shape`, 2026-10-09).
 *
 * An answer names its person only by what they typed, and the screen matches it by that name
 * alone. One it couldn't is opened here: **a single choice among the job's people**, built as
 * `CoverSheet` is — 44dp rows wearing `ChoiceMark`'s ring, each with its session count in muted
 * ink, which is how a coordinator tells which Ana. **Nobody in this job** is the list's zero,
 * closed off with the rod: someone answered who isn't in it, and the answer is then left out.
 * A press chooses and the screen closes the sheet.
 */
export function AnswerMatchSheet({
  visible,
  label,
  via,
  people,
  value,
  onChoose,
  onDismiss,
  bottomInset,
  topInset,
}: AnswerMatchSheetProps) {
  const colour = useColour();
  const [filter, setFilter] = useState('');
  const typed = filter.trim().toLocaleLowerCase();
  const shown =
    typed === ''
      ? people
      : people.filter((person) => person.name.toLocaleLowerCase().includes(typed));

  const close = () => {
    setFilter('');
    onDismiss();
  };
  const choose = (person: string | null) => {
    setFilter('');
    onChoose(person);
  };

  const row = (key: string | null, name: string, detail: string | undefined, index: number) => {
    const chosen = value === key;
    return (
      <Pressable
        key={key ?? ''}
        accessibilityRole="radio"
        aria-checked={chosen}
        accessibilityState={{ checked: chosen }}
        accessibilityLabel={detail === undefined ? name : `${name}, ${detail}`}
        onPress={() => choose(key)}
        style={({ pressed }) => [
          styles.row,
          key === null
            ? [styles.zero, { borderBottomColor: colour.borderStrong }]
            : index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
          pressed && { backgroundColor: colour.surfaceMuted },
        ]}
      >
        <ChoiceMark kind="one" chosen={chosen} />
        {/* The job's own names, so never caps. */}
        <Text variant="body" numberOfLines={1} style={[styles.name, chosen && styles.chosen]}>
          {name}
        </Text>
        {detail === undefined ? null : (
          <Text variant="body" tone="muted" numeric numberOfLines={1}>
            {detail}
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <Sheet
      visible={visible}
      title="Whose answer?"
      onDismiss={close}
      bottomInset={bottomInset}
      topInset={topInset}
      footer={<Button label="Cancel" variant="quiet" onPress={close} />}
    >
      <Text variant="body" style={styles.lead}>
        {via === 'link'
          ? `“${label}” answered the link. Which person in the job is it?`
          : `${label} shared their calendars. Which person in the job is it?`}
      </Text>
      {people.length > FILTER_FROM ? (
        <TextField
          label="Find a person"
          value={filter}
          onChange={setFilter}
          placeholder="Find a person"
        />
      ) : null}
      <View accessibilityRole="radiogroup" style={[styles.group, { borderColor: colour.border }]}>
        {row(null, 'Nobody in this job', undefined, 0)}
        {shown.map((person, index) => row(person.key, person.name, person.detail, index))}
      </View>
      {shown.length === 0 && people.length > 0 ? (
        <Text variant="body" tone="muted" style={styles.lead}>
          {`No person matches “${filter.trim()}”.`}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  // Hairline rows straight on the paper, a rule above and below the set (#507): no plate.
  group: { borderTopWidth: 1, borderBottomWidth: 1, marginTop: spacing.sm },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  zero: { borderBottomWidth: 2 },
  name: { flex: 1 },
  chosen: { fontWeight: '700' },
});
