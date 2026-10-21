/**
 * "Add an event in Kairos" (#720), as the config plugin writes it: Siri's App Shortcut on iOS and
 * the launcher's New event shortcut on Android. Nothing here builds anything; the plugin's pure
 * half takes parsed resources and hands them back, and the Swift is checked as text.
 */
import { describe, expect, it } from 'vitest';
import app from '../app.json';
import {
  ADD_EVENT_SWIFT,
  addShortcutLabel,
  declareShortcuts,
  shortcutsXml,
} from '../plugins/with-add-event-shortcut';
import { newEventPath } from '../src/new-event-link';

const SHORTCUTS = 'android.app.shortcuts';

/** The shape `withAndroidManifest` hands a plugin: xml2js output, attributes under `$`. */
function manifest(...activities: { $: Record<string, string>; 'meta-data'?: unknown[] }[]) {
  return { application: [{ activity: activities }] };
}

describe('the Android launcher shortcut', () => {
  it('points the main activity at the shortcuts, once', () => {
    const parsed = manifest({ $: { 'android:name': '.MainActivity' } });

    const out = declareShortcuts(declareShortcuts(parsed));

    expect(out.application[0].activity[0]['meta-data']).toEqual([
      { $: { 'android:name': SHORTCUTS, 'android:resource': '@xml/shortcuts' } },
    ]);
  });

  it('leaves other activities and the main activity’s other meta-data alone', () => {
    const other = { $: { 'android:name': 'com.example.Other' } };
    const kept = { $: { 'android:name': 'kept', 'android:value': 'yes' } };
    const parsed = manifest(other, { $: { 'android:name': '.MainActivity' }, 'meta-data': [kept] });

    const out = declareShortcuts(parsed);

    expect(out.application[0].activity[0]).toEqual({
      $: { 'android:name': 'com.example.Other' },
    });
    expect(out.application[0].activity[1]['meta-data']).toEqual([
      kept,
      { $: { 'android:name': SHORTCUTS, 'android:resource': '@xml/shortcuts' } },
    ]);
  });

  it('labels it New event, once', () => {
    const strings = { resources: { string: [{ $: { name: 'app_name' }, _: 'Kairos' }] } };

    addShortcutLabel(addShortcutLabel(strings));

    expect(strings.resources.string).toEqual([
      { $: { name: 'app_name' }, _: 'Kairos' },
      { $: { name: 'new_event_shortcut' }, _: 'New event' },
    ]);
  });

  it('opens Kairos’s own activity on the new-event link', () => {
    const xml = shortcutsXml(app.expo.android.package);

    expect(xml).toContain('android:targetPackage="app.kairos.client"');
    expect(xml).toContain('android:targetClass="app.kairos.client.MainActivity"');
    const link = /android:data="([^"]+)"/.exec(xml)![1]!;
    expect(newEventPath(link)).toBe('/?new=1');
  });
});

describe('the iOS App Shortcut', () => {
  it('names Kairos in every phrase, as Siri requires', () => {
    const phrases = [...ADD_EVENT_SWIFT.matchAll(/^\s+"(.+)",$/gm)].map((match) => match[1]);

    expect(phrases).toEqual([
      'Add an event in \\(.applicationName)',
      'New event in \\(.applicationName)',
    ]);
  });

  it('opens the app on the new-event link, with the sentence', () => {
    expect(ADD_EVENT_SWIFT).toContain('static let openAppWhenRun = true');
    expect(ADD_EVENT_SWIFT).toContain(`link.scheme = "${app.expo.scheme}"`);
    expect(ADD_EVENT_SWIFT).toContain('link.host = "new"');
    expect(ADD_EVENT_SWIFT).toContain('URLQueryItem(name: "text", value: sentence)');
    expect(newEventPath(`${app.expo.scheme}://new?text=C%2B%2B%20meetup`)).toBe(
      '/?new=1&text=C%2B%2B%20meetup',
    );
  });
});

describe('app.json', () => {
  it('runs the plugin', () => {
    expect(app.expo.plugins).toContain('./plugins/with-add-event-shortcut');
  });
});
