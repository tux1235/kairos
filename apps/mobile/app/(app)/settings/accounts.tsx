import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AccountList,
  Button,
  DisconnectSheet,
  ICloudSheet,
  OfferSheet,
  PROVIDER_NAME,
  Text,
  accountsOffer,
  spacing,
  useColour,
  type AccountProvider,
} from '@kairos/ui';
import { useAccounts } from '../../../src/accounts';
import { exceeds } from '../../../src/entitlements';
import { useEntitlements } from '../../../src/entitlements-store';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/** The providers, in the order they are offered. */
const PROVIDERS: readonly AccountProvider[] = ['google', 'microsoft', 'caldav'];

/** What each provider's button is called to a reader. The visible label is the name alone. */
const ADD_LABEL: Record<AccountProvider, string> = {
  google: 'Add a Google account',
  microsoft: 'Add an Outlook account',
  caldav: 'Add an iCloud account',
};

/** Where Apple makes an app-specific password. */
const APPLE_ACCOUNT_PAGE = 'https://account.apple.com/account/manage';

/**
 * The calendar accounts Kairos mirrors (#165, FR-2): Google, Outlook and iCloud (#158), each with
 * what it brings and whether it is working.
 *
 * **Every state says what it is.** Signed out, a build with no server, and a list that could not
 * be read each get a sentence of their own, because an empty list would read as "you have no
 * accounts" in all three — the silent failure NFR-9 exists to forbid.
 *
 * **The three providers are peers**, one press each, named by the provider alone — nobody's
 * calendar is the default one. With nothing connected they are loaded plates, because connecting
 * is the whole of what this screen is for; once an account is here they step down to `quiet`,
 * since the screen's primary work is then the accounts above them. A second account on a
 * provider is offered, not prevented (#211): the rows name themselves by address.
 *
 * **Reconnecting goes the way the account came in.** Google and Outlook go back through their
 * sign-in page; iCloud reopens its sheet with the Apple ID filled in, since only the password
 * can have gone wrong.
 *
 * **An account past the plan's limit is offered a plan instead** (#717): Free's third. The press
 * opens the offer rather than the provider; reconnecting is never limited, since the account is
 * already counted.
 */
export default function AccountsSettings() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const accounts = useAccounts();
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const disconnectingAccount = accounts.accounts.find((it) => it.id === disconnecting) ?? null;
  /** The iCloud sheet: closed, open for a new account, or open to reconnect one Apple ID. */
  const [icloud, setICloud] = useState<{ appleId: string | null } | null>(null);
  const [icloudError, setICloudError] = useState<string | null>(null);
  const [offering, setOffering] = useState(false);
  const { entitlements } = useEntitlements();
  const none = accounts.accounts.length === 0;

  const openICloud = (appleId: string | null) => {
    setICloudError(null);
    setICloud({ appleId });
  };

  const add = (provider: AccountProvider) => {
    if (exceeds(entitlements, 'connected_accounts', accounts.accounts.length + 1)) {
      setOffering(true);
    } else if (provider === 'caldav') openICloud(null);
    else void accounts.connect(provider);
  };

  const reconnect = (id: string) => {
    const account = accounts.accounts.find((it) => it.id === id);
    if (account === undefined) return;
    if (account.provider === 'caldav') openICloud(account.email);
    else void accounts.connect(account.provider);
  };

  return (
    <SettingsPage
      title="Accounts"
      back
      sheets={
        <>
          <ICloudSheet
            visible={icloud !== null}
            appleId={icloud?.appleId ?? null}
            busy={accounts.busy === 'connect'}
            error={icloudError}
            onConnect={(appleId, password) => {
              void accounts.connectICloud(appleId, password).then((error) => {
                setICloudError(error);
                if (error === null) setICloud(null);
              });
            }}
            onGetPassword={() => void WebBrowser.openBrowserAsync(APPLE_ACCOUNT_PAGE)}
            onDismiss={() => setICloud(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <OfferSheet
            visible={offering}
            offer={accountsOffer(entitlements?.limits.connected_accounts ?? 0)}
            onSeePlans={() => {
              setOffering(false);
              router.push('/settings/plans');
            }}
            onDismiss={() => setOffering(false)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
          <DisconnectSheet
            visible={disconnectingAccount !== null}
            provider={disconnectingAccount?.provider ?? 'google'}
            email={disconnectingAccount?.email ?? null}
            onConfirm={() => {
              if (disconnecting !== null) void accounts.disconnect(disconnecting);
              setDisconnecting(null);
            }}
            onDismiss={() => setDisconnecting(null)}
            bottomInset={insets.bottom}
            topInset={insets.top}
          />
        </>
      }
    >
      {accounts.state === 'unavailable' ? (
        <Text variant="body" tone="muted" style={settingsStyles.lead}>
          This build has no account, so there is nothing to connect a calendar to.
        </Text>
      ) : accounts.state === 'signed-out' ? (
        <View style={settingsStyles.lead}>
          <Text variant="body" tone="muted">
            Sign in to connect your calendars to Kairos.
          </Text>
          <View style={settingsStyles.actions}>
            <Button
              label="Sign in"
              variant="quiet"
              onPress={() => router.push('/settings/account')}
            />
          </View>
        </View>
      ) : accounts.state === 'unconfigured' ? (
        <Text variant="body" tone="muted" style={settingsStyles.lead}>
          This build has no Kairos server to connect a calendar through.
        </Text>
      ) : accounts.state === 'unreachable' ? (
        <View style={settingsStyles.lead}>
          <Text variant="body" tone="danger">
            Kairos can’t reach your accounts right now. Your calendars on this phone are unaffected.
          </Text>
          <View style={settingsStyles.actions}>
            <Button label="Try again" variant="quiet" onPress={() => void accounts.refresh()} />
          </View>
        </View>
      ) : accounts.state === 'ready' ? (
        <>
          {accounts.accounts.length > 0 ? (
            <View style={settingsStyles.group}>
              <AccountList
                accounts={accounts.accounts}
                busy={accounts.busy}
                onSync={(id) => void accounts.sync(id)}
                onReconnect={reconnect}
                onDisconnect={setDisconnecting}
              />
            </View>
          ) : null}
          {accounts.failure !== null ? (
            <Text variant="body" tone="danger" style={settingsStyles.lead}>
              {accounts.failure}
            </Text>
          ) : null}
          <View
            style={[
              settingsStyles.group,
              accounts.accounts.length > 0 && { borderTopColor: colour.border },
            ]}
          >
            <Text variant="body" tone="muted" style={settingsStyles.lead}>
              {none
                ? 'Your Google, Outlook and iCloud calendars, merged into this board. Changes go both ways.'
                : 'Add another account.'}
            </Text>
            <View style={styles.providers}>
              {PROVIDERS.map((provider) => (
                <Button
                  key={provider}
                  label={PROVIDER_NAME[provider]}
                  accessibilityLabel={ADD_LABEL[provider]}
                  variant={none ? undefined : 'quiet'}
                  disabled={accounts.busy === 'connect'}
                  onPress={() => add(provider)}
                />
              ))}
            </View>
          </View>
        </>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  // Three names fit one row at 390dp; a larger font scale wraps them rather than clipping one.
  providers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
