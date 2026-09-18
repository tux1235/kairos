import { StyleSheet, View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export type AccountProvider = 'google' | 'microsoft' | 'caldav';
/** `revoked` is absent: a disconnected account is not one the person has. */
export type AccountStatus = 'active' | 'reauth_required' | 'error';

export interface AccountListItem {
  id: string;
  provider: AccountProvider;
  status: AccountStatus;
  /** The names of the calendars it mirrors, in the order Settings lists them. */
  calendars: readonly string[];
}

export interface AccountListProps {
  accounts: readonly AccountListItem[];
  /** The account an action is running on. Its controls hold still until it ends. */
  busy: string | null;
  onSync: (id: string) => void;
  onReconnect: (id: string) => void;
  onDisconnect: (id: string) => void;
}

export const PROVIDER_NAME: Record<AccountProvider, string> = {
  google: 'Google',
  microsoft: 'Outlook',
  caldav: 'CalDAV',
};

/** A failed account, in words — never the danger ink alone (NFR-6). */
const FAILURE: Record<Exclude<AccountStatus, 'active'>, string> = {
  reauth_required: 'Sign in again to keep syncing',
  error: 'Last sync failed',
};

/**
 * The connected calendar accounts (#165, FR-2): each one, what it brings, and whether it works.
 *
 * **An account is named by its provider and its calendars**, because that is all anyone knows
 * about it yet: the contract has no address to show (#211), and `Work · Birthdays` is what a
 * person recognises an account by anyway. The calendars are their own words, so they are body
 * text in muted ink, never tracked caps.
 *
 * **A failed account replaces that reading with what went wrong**, in `danger` ink and in words,
 * and its controls change to the way out: an account that needs signing in again offers
 * `Reconnect` as the one loaded member on the row, because nothing else on it will work until
 * that is done. A failed sync keeps `Sync now`, which is its retry. Silent failure is the
 * competitor complaint this product answers (NFR-9), so a failed account never looks like a
 * working one.
 *
 * **Every control names its account** — `Disconnect Google` to a reader, `Disconnect` on screen —
 * so two accounts' buttons are not two identical names. `Disconnect` is a ruled danger control,
 * stated rather than amplified, and asks first (`DisconnectSheet`).
 */
export function AccountList({
  accounts,
  busy,
  onSync,
  onReconnect,
  onDisconnect,
}: AccountListProps) {
  const colour = useColour();

  return (
    <View>
      {accounts.map((account, index) => {
        const name = PROVIDER_NAME[account.provider];
        const held = busy === account.id;
        const reading =
          account.status === 'active'
            ? account.calendars.length > 0
              ? account.calendars.join(' · ')
              : 'No calendars yet'
            : FAILURE[account.status];
        return (
          <View
            key={account.id}
            style={[
              styles.row,
              index < accounts.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: colour.border,
              },
            ]}
          >
            <Text variant="heading">{name}</Text>
            <Text variant="body" tone={account.status === 'active' ? 'muted' : 'danger'}>
              {reading}
            </Text>
            <View style={styles.controls}>
              {account.status === 'reauth_required' ? (
                <Button
                  label="Reconnect"
                  accessibilityLabel={`Reconnect ${name}`}
                  disabled={held}
                  onPress={() => onReconnect(account.id)}
                />
              ) : (
                <Button
                  label="Sync now"
                  variant="quiet"
                  accessibilityLabel={`Sync ${name} now`}
                  disabled={held}
                  onPress={() => onSync(account.id)}
                />
              )}
              <Button
                label="Disconnect"
                variant="danger"
                accessibilityLabel={`Disconnect ${name}`}
                disabled={held}
                onPress={() => onDisconnect(account.id)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * The accounts in one reading, for the Settings index: none, which providers, or which one needs
 * attention — so a failed account is visible from the index without opening the section.
 */
export function accountsReading(accounts: readonly AccountListItem[]): string {
  if (accounts.length === 0) return 'None connected';
  const failed = accounts.find((it) => it.status !== 'active');
  if (failed !== undefined) return `${PROVIDER_NAME[failed.provider]} needs attention`;
  return [...new Set(accounts.map((it) => PROVIDER_NAME[it.provider]))].join(' · ');
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md, gap: spacing.xs },
  // The controls wrap under the reading rather than beside it: a calendar list is long, and a
  // row that put two buttons beside it would squeeze the names into one word per line.
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm },
});
