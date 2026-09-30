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
  /**
   * The address the account is signed in as (`0008`, #211). `null` on a connection made before
   * that migration, and on a provider with no address of its own to give (#158) — the row falls
   * back to naming it by its provider, which is what it did before this existed.
   */
  email: string | null;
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

/**
 * `caldav` reads as iCloud because iCloud is the only CalDAV server Kairos connects to: the
 * server takes no address of its own for one (#158), so a person has no other CalDAV account here.
 */
export const PROVIDER_NAME: Record<AccountProvider, string> = {
  google: 'Google',
  microsoft: 'Outlook',
  caldav: 'iCloud',
};

/** A failed account, in words — never the danger ink alone (NFR-6). */
const FAILURE: Record<Exclude<AccountStatus, 'active'>, string> = {
  reauth_required: 'Sign in again to keep syncing',
  error: 'Last sync failed',
};

/**
 * What to call this account in a sentence or on a control: the address it is signed in as, and
 * its provider's name only when there is no address. Two accounts on one provider are the case
 * this exists for — `Disconnect Google` twice names neither of them (#211).
 */
export function accountName(account: Pick<AccountListItem, 'provider' | 'email'>): string {
  return account.email ?? PROVIDER_NAME[account.provider];
}

/**
 * The connected calendar accounts (#165, FR-2): each one, what it brings, and whether it works.
 *
 * **An account leads with the address it is signed in as** (#211), because with two accounts on
 * one provider that is the only thing telling them apart — `Google` twice names neither. The
 * provider then folds into the reading under it as the first of the things the account brings,
 * on the same `·` the calendars already use: `Google · Work · Birthdays`. An account with no
 * address (a connection older than `0008`, or a provider that gives none) leads with its
 * provider instead and drops it from the reading, which is exactly the row this was before.
 * The calendars are their own words, so they are body text in muted ink, never tracked caps.
 *
 * **A failed account replaces that reading with what went wrong**, in `danger` ink and in words,
 * and its controls change to the way out: an account that needs signing in again offers
 * `Reconnect` as the one loaded member on the row, because nothing else on it will work until
 * that is done. A failed sync keeps its refresh, which is its retry. Silent failure is the
 * competitor complaint this product answers (NFR-9), so a failed account never looks like a
 * working one.
 *
 * **Sync and disconnect are marks beside the address** (the icons pass, owner, 2026-09-30):
 * refresh, and a close in `danger` ink on a ruled danger member — stated rather than amplified,
 * and it still asks first (`DisconnectSheet`). **Every control names its account** —
 * `Disconnect Google` to a reader — so two accounts' buttons are not two identical names.
 * Reconnect stays a word, because it is the way out of a failure and must read as the thing to do.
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
        const name = accountName(account);
        // One address on several providers (#295): the controls name the provider as well, or
        // `Sync maya@gmail.com now` is three identical buttons to a screen reader.
        const shared =
          account.email !== null && accounts.filter((it) => it.email === account.email).length > 1;
        const control = shared ? `${PROVIDER_NAME[account.provider]} ${name}` : name;
        const held = busy === account.id;
        const brings =
          account.calendars.length > 0 ? account.calendars.join(' · ') : 'No calendars yet';
        const reading =
          account.status !== 'active'
            ? FAILURE[account.status]
            : account.email === null
              ? brings
              : `${PROVIDER_NAME[account.provider]} · ${brings}`;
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
            <View style={styles.head}>
              <Text variant="heading" style={styles.name}>
                {name}
              </Text>
              {account.status === 'reauth_required' ? null : (
                <Button
                  label={`Sync ${control} now`}
                  icon="refresh"
                  variant="quiet"
                  disabled={held}
                  onPress={() => onSync(account.id)}
                />
              )}
              <Button
                label={`Disconnect ${control}`}
                icon="close"
                variant="danger"
                disabled={held}
                onPress={() => onDisconnect(account.id)}
              />
            </View>
            <Text variant="body" tone={account.status === 'active' ? 'muted' : 'danger'}>
              {reading}
            </Text>
            {account.status === 'reauth_required' ? (
              <View style={styles.controls}>
                <Button
                  label="Reconnect"
                  accessibilityLabel={`Reconnect ${control}`}
                  disabled={held}
                  onPress={() => onReconnect(account.id)}
                />
              </View>
            ) : null}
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
  // The two marks sit beside the address, not under the calendars: 44dp each, they leave the
  // address most of a 390dp row, and the calendar list under it keeps the whole width.
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // The address yields and wraps; the marks keep their size at the end.
  name: { flex: 1 },
  // Reconnect is a word on the loaded plate, under the reading of what went wrong.
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm },
});
