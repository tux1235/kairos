/**
 * A platform file Metro would never pick (#825). Metro tries each source extension in turn and,
 * within one, the platform's name before the plain one: `x.android.ts`, `x.native.ts`, `x.ts`,
 * then `x.android.tsx`. So a plain `x.ts` beside `x.android.tsx` wins on Android, and the
 * platform file is dead code on the phone it was written for. That left the widget's task
 * handler unregistered, so the launcher never drew the widget.
 */
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Expo's default `resolver.sourceExts`, in Metro's order (`metro.config.js` keeps it). */
const SOURCE_EXTS = ['ts', 'tsx', 'mjs', 'js', 'jsx'];

const ROOT = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

/** Each platform file, with the plain sibling Metro would resolve to instead. */
function shadowed(paths: readonly string[]): string[] {
  const present = new Set(paths);
  return paths.flatMap((path) => {
    const match = /^(.*)\.(?:android|ios|web|native)\.(\w+)$/.exec(path);
    if (match === null) return [];
    const [, base = '', ext = ''] = match;
    const at = SOURCE_EXTS.indexOf(ext);
    if (at < 0) return [];
    const earlier = SOURCE_EXTS.slice(0, at);
    return earlier
      .filter((e) => present.has(`${base}.${e}`))
      .map((e) => `${relative(ROOT, path)} is shadowed by ${relative(ROOT, `${base}.${e}`)}`);
  });
}

describe('platform files', () => {
  it('finds a plain .ts beside a platform .tsx', () => {
    expect(shadowed(['/a/x.ts', '/a/x.android.tsx', '/a/y.android.ts', '/a/y.tsx'])).toHaveLength(
      1,
    );
  });

  it('are each reachable on their own platform', () => {
    const paths = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'app'))];

    expect(shadowed(paths)).toEqual([]);
  });
});
