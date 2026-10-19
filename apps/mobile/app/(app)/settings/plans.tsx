import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Field, PlanList, TIER_NAME, Text, planReading } from '@kairos/ui';
import { useEntitlements } from '../../../src/entitlements-store';
import { useHomeTimeZone } from '../../../src/home-time-zone';
import { SettingsPage, settingsStyles } from '../../../src/settings-page';

/**
 * The plans, and which one is yours (#717, SSD §9.2, owner through `shape`, 2026-10-19).
 *
 * The caller's plan is the server's answer (ADR-034), the kept one while offline. Under it the
 * plans are described, with no prices and nothing to buy yet: those come with #713 and #714, and
 * the paywall stays switched off until they do, so nobody meets this page without them.
 *
 * **Every state says what it is**, as Accounts does: signed out and a plan that couldn't be read
 * each get their sentence, and the plans are listed under both, since what a plan adds doesn't
 * depend on knowing yours.
 */
export default function PlansSettings() {
  const { state, entitlements, refresh } = useEntitlements();
  const homeTimeZone = useHomeTimeZone();
  const reading = entitlements === null ? null : planReading(entitlements, homeTimeZone);
  // Nothing above the list while loading, or when the list's own mark says all there is.
  const underRule =
    entitlements !== null
      ? reading === TIER_NAME[entitlements.tier]
      : state !== 'signed-out' && state !== 'unreachable' && state !== 'unconfigured';

  return (
    <SettingsPage title="Plans" back>
      {entitlements !== null ? (
        // The list marks the plan already; this says only what the list can't: when it renews,
        // ends or comes through a group.
        underRule ? null : (
          <View style={settingsStyles.group}>
            <Field label="Your plan" last>
              <Text variant="body" numeric>
                {reading}
              </Text>
            </Field>
          </View>
        )
      ) : state === 'signed-out' ? (
        <View style={settingsStyles.lead}>
          <Text variant="body" tone="muted">
            Sign in to see your plan.
          </Text>
          <View style={settingsStyles.actions}>
            <Button
              label="Sign in"
              variant="quiet"
              onPress={() => router.push('/settings/account')}
            />
          </View>
        </View>
      ) : state === 'unreachable' || state === 'unconfigured' ? (
        <View style={settingsStyles.lead}>
          <Text variant="body" tone="danger">
            Kairos can’t check your plan right now.
          </Text>
          <View style={settingsStyles.actions}>
            <Button label="Try again" variant="quiet" onPress={() => void refresh()} />
          </View>
        </View>
      ) : null}

      {/* The first plan's own hairline is the rule under whatever is above it, if anything is. */}
      <View style={settingsStyles.group}>
        <PlanList tier={entitlements?.tier} underRule={underRule} />
      </View>
    </SettingsPage>
  );
}
