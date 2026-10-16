import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Head from 'expo-router/head';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Grain, Text, ThemeProvider, spacing } from '@kairos/ui';
import { unsubscribeEmail, type UnsubscribeResult } from '../../src/roster-email';
import { SettingsPage } from '../../src/settings-page';

/**
 * Unsubscribing from Kairos's email (#580, #459, NFR-5): an invitation email's visible link opens
 * this page on the `web` service. A mail app's own Unsubscribe button already works through the
 * one-click header; this is for the person who clicks the link.
 *
 * **Nothing happens until the button is pressed.** Mail scanners follow every link in an email,
 * and one that unsubscribed on load would unsubscribe people who never asked. Outside the tab
 * shell, like the availability link: the theme and the safe area, and nothing else.
 */
export default function UnsubscribeRoute() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Head>
          <title>Kairos</title>
          <meta name="robots" content="noindex, nofollow" />
        </Head>
        {/* The page's main content, on the web (#738): it has no shell around it to say so. */}
        <View role={Platform.OS === 'web' ? 'main' : undefined} style={styles.main}>
          <UnsubscribePage />
        </View>
        <Grain />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const SAID: Record<Exclude<UnsubscribeResult, 'done'>, string> = {
  'not-found': 'This link doesn’t work. It may be from an old email, or cut short.',
  unavailable: 'Kairos can’t be reached right now. Try again.',
};

function UnsubscribePage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UnsubscribeResult | null>(null);

  const confirm = async () => {
    setBusy(true);
    setResult(await unsubscribeEmail(token));
    setBusy(false);
  };

  return (
    <SettingsPage title="Unsubscribe">
      <View style={styles.body} accessibilityLiveRegion="polite">
        {result === 'done' ? (
          <Text variant="heading">Done. Kairos won’t email this address again.</Text>
        ) : (
          <>
            <Text>
              Stop all email from Kairos to this address? Nobody will be able to send you a link or
              a schedule through Kairos again.
            </Text>
            <View style={styles.actions}>
              <Button
                label={busy ? 'Unsubscribing…' : 'Unsubscribe'}
                disabled={busy}
                onPress={() => void confirm()}
              />
            </View>
            {result === null ? null : <Text tone="danger">{SAID[result]}</Text>}
          </>
        )}
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  main: { flex: 1 },
  body: { paddingVertical: spacing.md, gap: spacing.md },
  actions: { flexDirection: 'row' },
});
