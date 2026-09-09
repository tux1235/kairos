/**
 * The one line of the Android manifest `app.json` cannot write (#49, and the exact-alarm fix).
 *
 * `expo.android.permissions` is an array of names; `android:maxSdkVersion` is an attribute on the
 * element, and there is no shape in the config for it — so a config plugin edits the generated
 * manifest instead. **Getting it wrong is silent**, which is why this is tested at all: put the
 * attribute on the wrong permission and the manifest is still valid, the app still installs, and
 * the first anyone hears of it is a Play review. Nothing here builds anything; the plugin's pure
 * half takes a parsed manifest and hands it back.
 */
import { describe, expect, it } from 'vitest';
import { capExactAlarm } from '../plugins/with-exact-alarm-max-sdk';

const SCHEDULE = 'android.permission.SCHEDULE_EXACT_ALARM';
const USE = 'android.permission.USE_EXACT_ALARM';

/** The shape `withAndroidManifest` hands a plugin: xml2js output, attributes under `$`. */
function manifest(...names: string[]) {
  return { 'uses-permission': names.map((name) => ({ $: { 'android:name': name } })) };
}

function attributes(parsed: ReturnType<typeof manifest>, name: string) {
  return parsed['uses-permission'].find((entry) => entry.$['android:name'] === name)?.$ as
    Record<string, string> | undefined;
}

describe('capping SCHEDULE_EXACT_ALARM at Android 12L', () => {
  it('puts the ceiling on the permission that has one', () => {
    const parsed = capExactAlarm(manifest(USE, SCHEDULE));

    expect(attributes(parsed, SCHEDULE)?.['android:maxSdkVersion']).toBe('32');
  });

  it('leaves USE_EXACT_ALARM unbounded, because 13 and up is exactly where it applies', () => {
    // The two are a pair and only one of them is version-limited. Capping both would leave
    // Android 13+ with no exact-alarm permission at all — and alerts silently inexact again,
    // which is the defect the device pass of 2026-09-09 was run to catch.
    const parsed = capExactAlarm(manifest(USE, SCHEDULE));

    expect(attributes(parsed, USE)).toEqual({ 'android:name': USE });
  });

  it('does not add the permission it did not find', () => {
    // A plugin that both declares a permission and constrains it is a permission nobody can
    // find by reading `app.json`. If the declaration ever leaves, this leaves with it.
    const parsed = capExactAlarm(manifest(USE));

    expect(parsed['uses-permission']).toHaveLength(1);
  });

  it('survives a manifest that declares no permissions at all', () => {
    expect(() => capExactAlarm({} as ReturnType<typeof manifest>)).not.toThrow();
  });
});
