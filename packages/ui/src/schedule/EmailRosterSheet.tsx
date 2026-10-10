import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { ChoiceMark } from '../components/ChoiceMark';
import { Field } from '../components/Field';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TextField } from '../components/TextField';
import { WHEEL_ITEM_HEIGHT } from '../components/wheel-geometry';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface RosterGroup {
  id: string;
  name: string;
}

/** One person on the chosen group's roster, with what became of their last email for this job. */
export interface RosterPerson {
  id: string;
  name: string;
  /** No address: on the roster, but nobody can email them. */
  email: string | null;
  /** Their last email's outcome in words (`Sent`, `Bounced: Mailbox full`). Absent: never sent. */
  status?: string;
  /** Whether that outcome is a failure, drawn in danger ink as well as said. */
  failed?: boolean;
}

export interface NewGroupValue {
  name: string;
  /** Pasted lines, a name and an address each. */
  people: string;
}

export interface EmailRosterSheetProps {
  visible: boolean;
  /** `Email the link` or `Email the feed`. */
  title: string;
  /** The coordinator's groups, oldest first; `null` while they are read. */
  groups: readonly RosterGroup[] | null;
  groupId: string | null;
  onChooseGroup: (id: string) => void;
  /** The chosen group's roster; `null` while it is read, or while a group is being made. */
  people: readonly RosterPerson[] | null;
  /** Who is ticked, by member id. */
  chosen: ReadonlySet<string>;
  onChosenChange: (chosen: ReadonlySet<string>) => void;
  /** A new group is being made, in place of choosing one. */
  making: boolean;
  onStartMaking: () => void;
  newGroup: NewGroupValue;
  onNewGroupChange: (value: NewGroupValue) => void;
  /** Read a roster from a CSV file into the People field. Absent where no picker exists. */
  onPickFile?: () => void;
  onMake: () => void;
  /** Making the group, or sending. The action holds still until it ends. */
  busy: boolean;
  /** Why the last attempt didn't go, in words meant for a person. */
  error: string | null;
  /** Sent: each row says what became of its email, and the sheet closes with Done. */
  sent: boolean;
  onSend: () => void;
  onDismiss: () => void;
  bottomInset?: number;
  topInset?: number;
}

/**
 * Emailing a group's roster a job's link or feed (#580, D-2, D-3; the owner's pick through
 * Impeccable, 2026-10-10: a group chosen, or made from lines pasted or a CSV).
 *
 * **Two lists on hairlines, the editor's construction.** GROUP lists the coordinator's groups as
 * single choices with `New group` last; choosing it opens the group's name and a People field for
 * pasted lines, with a quiet `Choose a .csv file`. PEOPLE lists the chosen roster as ticks, each
 * name over its address in muted ink. Someone with no address is listed and can't be ticked.
 *
 * **Each email's outcome is on its person's row** (NFR-9), from the server's record, so a bounce
 * that arrives later is there the next time the sheet opens. A failure is in danger ink and says
 * why. The primary action counts who is ticked (`Email 12 people`), and becomes Done once sent.
 */
export function EmailRosterSheet({
  visible,
  title,
  groups,
  groupId,
  onChooseGroup,
  people,
  chosen,
  onChosenChange,
  making,
  onStartMaking,
  newGroup,
  onNewGroupChange,
  onPickFile,
  onMake,
  busy,
  error,
  sent,
  onSend,
  onDismiss,
  bottomInset,
  topInset,
}: EmailRosterSheetProps) {
  const colour = useColour();
  const canMake = newGroup.name.trim() !== '' && newGroup.people.trim() !== '';
  const count = chosen.size;

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChosenChange(next);
  };

  const footer = sent ? (
    <Button label="Done" onPress={onDismiss} />
  ) : making ? (
    <>
      <Button label="Cancel" variant="quiet" onPress={onDismiss} />
      <Button
        label={busy ? 'Making…' : 'Make the group'}
        disabled={busy || !canMake}
        onPress={onMake}
      />
    </>
  ) : (
    <>
      <Button label="Cancel" variant="quiet" onPress={onDismiss} />
      <Button
        label={busy ? 'Sending…' : `Email ${count} ${count === 1 ? 'person' : 'people'}`}
        disabled={busy || count === 0}
        onPress={onSend}
      />
    </>
  );

  const groupRows = [
    ...(groups ?? []).map((group) => ({
      key: group.id,
      name: group.name,
      chosen: !making && group.id === groupId,
    })),
    { key: '', name: 'New group', chosen: making },
  ];

  return (
    <Sheet
      visible={visible}
      tall
      title={title}
      onDismiss={onDismiss}
      bottomInset={bottomInset}
      topInset={topInset}
      notice={error !== null ? <Notice message={error} tone="failure" /> : undefined}
      footer={footer}
    >
      <Text variant="body" style={styles.lead}>
        Each person gets an email of their own. They need no account, and can unsubscribe from it.
      </Text>

      <Text variant="caption" tone="faint" caps style={styles.key}>
        Group
      </Text>
      {groups === null ? (
        <Text variant="body" tone="muted" style={styles.wait}>
          Reading your groups…
        </Text>
      ) : (
        <View style={[styles.group, { borderColor: colour.border }]}>
          {groupRows.map((row, index) => (
            <Pressable
              key={row.key}
              accessibilityRole="radio"
              aria-checked={row.chosen}
              accessibilityLabel={`Group, ${row.name}`}
              disabled={sent}
              onPress={() => {
                if (row.chosen) return;
                if (row.key === '') onStartMaking();
                else onChooseGroup(row.key);
              }}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: 1, borderTopColor: colour.border },
                pressed && { backgroundColor: colour.surfaceMuted },
              ]}
            >
              <ChoiceMark kind="one" chosen={row.chosen} />
              <Text
                variant="body"
                numberOfLines={1}
                style={[styles.identity, row.chosen ? styles.chosen : null]}
              >
                {row.name}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {making ? (
        <View style={styles.making}>
          <Field label="Group name">
            <TextField
              label="Group name"
              value={newGroup.name}
              onChange={(name) => onNewGroupChange({ ...newGroup, name })}
              placeholder="Group name"
            />
          </Field>
          <Field label="People" last>
            <TextField
              label="People, one a line: name, email"
              multiline
              value={newGroup.people}
              onChange={(pasted) => onNewGroupChange({ ...newGroup, people: pasted })}
              placeholder="One a line: name, email"
            />
          </Field>
          {onPickFile === undefined ? null : (
            <View style={styles.file}>
              <Button label="Choose a .csv file" variant="quiet" onPress={onPickFile} />
            </View>
          )}
          <Text variant="caption" tone="muted">
            Paste from a spreadsheet or an email. A CSV needs a name column; email is read too.
          </Text>
        </View>
      ) : groupId === null ? null : (
        <>
          <Text variant="caption" tone="faint" caps style={styles.key}>
            People
          </Text>
          {people === null ? (
            <Text variant="body" tone="muted" style={styles.wait}>
              Reading the roster…
            </Text>
          ) : people.length === 0 ? (
            <Text variant="body" tone="muted" style={styles.wait}>
              Nobody is on this roster yet.
            </Text>
          ) : (
            <View style={[styles.group, { borderColor: colour.border }]}>
              {people.map((person, index) => {
                const ticked = person.email !== null && chosen.has(person.id);
                const rule = index > 0 && { borderTopWidth: 1, borderTopColor: colour.border };
                const body = (
                  <>
                    <View style={styles.identity}>
                      <Text variant="body" numberOfLines={1}>
                        {person.name}
                      </Text>
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        {person.email ?? 'No address'}
                      </Text>
                    </View>
                    {person.status === undefined ? null : (
                      <Text
                        variant="caption"
                        tone={person.failed === true ? 'danger' : 'muted'}
                        style={styles.status}
                      >
                        {person.status}
                      </Text>
                    )}
                  </>
                );
                return person.email === null ? (
                  <View key={person.id} style={[styles.row, styles.unreachable, rule]}>
                    {body}
                  </View>
                ) : (
                  <Pressable
                    key={person.id}
                    accessibilityRole="checkbox"
                    aria-checked={ticked}
                    accessibilityLabel={`${person.name}, ${person.email}`}
                    accessibilityHint={person.status}
                    disabled={sent}
                    onPress={() => toggle(person.id)}
                    style={({ pressed }) => [
                      styles.row,
                      rule,
                      pressed && { backgroundColor: colour.surfaceMuted },
                    ]}
                  >
                    <ChoiceMark kind="many" chosen={ticked} />
                    {body}
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { paddingVertical: spacing.sm },
  key: { paddingTop: spacing.md, paddingBottom: spacing.xs },
  wait: { paddingVertical: spacing.sm },
  // `CalendarChoiceList`'s group: hairline rows straight on the paper, a rule above and below.
  group: { borderTopWidth: 1, borderBottomWidth: 1 },
  row: {
    minHeight: WHEEL_ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  // Lined up with the ticked rows' names, past where a mark would be.
  unreachable: { paddingLeft: spacing.md + 20 + spacing.sm },
  identity: { flex: 1 },
  chosen: { fontWeight: '700' },
  status: { flexShrink: 1, maxWidth: '45%', textAlign: 'right' },
  making: { paddingTop: spacing.sm, gap: spacing.xs },
  file: { flexDirection: 'row', paddingVertical: spacing.xs },
});
