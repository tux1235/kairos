import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_HEIGHT, WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { radius, spacing, wash } from '../tokens';
import { addInvitee, invitingRows, removeInvitee, replyWord } from './invitees';
import type { Invitee } from './invitees';

export interface InviteeListProps {
  /** The accessible name prefixed onto every row: `Invitees, ana@example.com, accepted`. */
  label: string;
  /** Who the event invites, less its organiser. */
  value: readonly Invitee[];
  /** Every address other events invite, offered whether or not this one does (`inviteesIn`). */
  known: readonly string[];
  onChange: (invitees: Invitee[]) => void;
}

/**
 * Who an event invites (FR-8, #308), and what each of them answered.
 *
 * **`TagList`'s construction, because invitees are a set too**: a boxed field above 44dp rows that
 * are every one a checkbox, a chosen row a loaded member. The rows are **this event's people first,
 * as added, then everyone else invited before**, so asking the same colleague to a second meeting
 * is a press rather than a retyping that might come out `ana@exmaple.com`.
 *
 * A chosen row carries the **reply at its far end** — `Accepted`, `Awaiting` — in `onFieldMuted`,
 * the secondary ink a loaded member has. The word is the state, not a colour (NFR-6), and it is
 * the provider's (#161): nothing on this plane changes an answer.
 *
 * Two deliberate differences from `TagList`:
 *
 * - **No `None` row.** Its zero clears the set in one press, and here the set is a meeting's
 *   guest list: one press would uninvite everybody. Each person comes off with their own press.
 * - **A refused address stays in the field** with a sentence under it saying why, so it is
 *   corrected rather than retyped. The sentence goes on the next keystroke, which is the
 *   correction it asked for.
 */
export function InviteeList({ label, value, known, onChange }: InviteeListProps) {
  const colour = useColour();
  const [typed, setTyped] = useState('');
  const [refused, setRefused] = useState<string | null>(null);
  const rows = invitingRows(value, known);

  const add = () => {
    const result = addInvitee(value, typed);
    if ('refused' in result) {
      setRefused(result.refused);
      return;
    }
    setTyped('');
    if (result.invitees !== value) onChange([...result.invitees]);
  };

  return (
    <>
      <TextField
        label="Invite by email"
        kind="email"
        value={typed}
        onChange={(next) => {
          setTyped(next);
          setRefused(null);
        }}
        onCommit={add}
        placeholder="Add an email address"
      />
      {refused === null ? null : (
        <Text variant="body" tone="danger" style={styles.refused}>
          {refused}
        </Text>
      )}
      {rows.length === 0 ? null : (
        <View
          style={[styles.group, { backgroundColor: colour.surface, borderColor: colour.border }]}
        >
          <ScrollView>
            {rows.map(({ email, invitee }, index) => {
              const chosen = invitee !== null;
              const reply = invitee === null ? null : replyWord(invitee.rsvp);
              return (
                // Keyed by position, not address: choosing someone lists them first, and a keyed
                // row moving to the top as it gains the wash crashed Android (#308's device check).
                <Pressable
                  key={index}
                  accessibilityRole="checkbox"
                  aria-checked={chosen}
                  accessibilityLabel={
                    label + ', ' + email + (reply === null ? '' : ', ' + reply.toLowerCase())
                  }
                  onPress={() =>
                    onChange(
                      chosen
                        ? removeInvitee(value, email)
                        : [...value, { email, rsvp: 'needs_action' }],
                    )
                  }
                  style={({ pressed }) => [
                    styles.row,
                    index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                    chosen && {
                      backgroundColor: colour.field,
                      ...wash(colour.field, colour.fieldLift),
                    },
                    pressed && !chosen && { backgroundColor: colour.surfaceMuted },
                    pressed && chosen && { backgroundColor: colour.fieldPressed },
                  ]}
                >
                  {/* An address is the person's own words, so never caps (The Caps Names Things
                      Rule); it yields to the reply, which has to stay whole. */}
                  <Text
                    variant="body"
                    tone={chosen ? 'onField' : 'default'}
                    numberOfLines={1}
                    style={[styles.address, chosen ? styles.chosen : null]}
                  >
                    {email}
                  </Text>
                  {reply === null ? null : (
                    <Text variant="label" tone="onFieldMuted" numberOfLines={1}>
                      {reply}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // `TagList`'s group: a step below the field, capped at a wheel's height so this plane is the
  // same size as the others.
  group: {
    borderWidth: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
    maxHeight: WHEEL_HEIGHT,
    marginTop: spacing.sm,
  },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  address: { flexShrink: 1, flexGrow: 1 },
  chosen: { fontWeight: '700' },
  refused: { paddingTop: spacing.xs },
});
