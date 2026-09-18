import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountList, Button, DisconnectSheet, Text, useColour } from '@kairos/ui';
import { useAccounts } from '../../src/accounts';
import { SettingsPage, settingsStyles } from '../../src/settings-page';

/**
 * The calendar accounts Kairos mirrors (#165, FR-2): Google today, each with what it brings and
 * whether it is working.
 *
 * **Every state says what it is.** Signed out, a build with no server, and a list that could not
 * be read each get a sentence of their own, because an empty list would read as "you have no
 * accounts" in all three — the silent failure NFR-9 exists to forbid.
 *
 * **`Connect Google` is offered once.** The server keeps one Google connection per person and a
 * second would overwrite the first (#211), so while one is connected the button is not there to
 * be pressed into that. Outlook and iCloud are not drawn at all until something stands behind them.
 */
export default function AccountsSettings() {
  const colour = useColour();
  const insets = useSafeAreaInsets();
  const accounts = useAccounts();
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const disconnectingAccount = accounts.accounts.find((it) => it.id === disconnecting) ?? null;
  const hasGoogle = accounts.accounts.some((it) => it.provider === 'google');

  return (
    <SettingsPage
      title="Accounts"
      back
      sheets={
        <DisconnectSheet
          visible={disconnectingAccount !== null}
          provider={disconnectingAccount?.provider ?? 'google'}
          onConfirm={() => {
            if (disconnecting !== null) void accounts.disconnect(disconnecting);
            setDisconnecting(null);
          }}
          onDismiss={() => setDisconnecting(null)}
          bottomInset={insets.bottom}
          topInset={insets.top}
        />
      }
    >
      {accounts.state === 'unavailable' ? (
        <Text variant="body" tone="muted" style={settingsStyles.lead}>
          This build has no account, so there is nothing to connect a calendar to.
        </Text>
      ) : accounts.state === 'signed-out' ? (
        <View style={settingsStyles.lead}>
          <Text variant="body" tone="muted">
            Sign in to connect your Google calendars to Kairos.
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
                onReconnect={() => void accounts.connectGoogle()}
                onDisconnect={setDisconnecting}
              />
            </View>
          ) : null}
          {accounts.failure !== null ? (
            <Text variant="body" tone="danger" style={settingsStyles.lead}>
              {accounts.failure}
            </Text>
          ) : null}
          {!hasGoogle ? (
            <View
              style={[
                settingsStyles.group,
                accounts.accounts.length > 0 && { borderTopColor: colour.border },
              ]}
            >
              <Text variant="body" tone="muted" style={settingsStyles.lead}>
                Your Google calendars, merged into this board. Changes go both ways.
              </Text>
              <View style={settingsStyles.actions}>
                <Button
                  label="Connect Google"
                  disabled={accounts.busy === 'connect'}
                  onPress={() => void accounts.connectGoogle()}
                />
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </SettingsPage>
  );
}
