/**
 * `expo-crypto` in the harness — Node's own generator, which is the same one it wraps.
 *
 * A native module, so it is stubbed for the same reason as the other six: on a device it reaches
 * the platform's CSPRNG, and there is no platform here. What it substitutes is only the *source*
 * of the id, never what the store does with it — a save that mints no id, or reuses one, still
 * fails a test.
 */
import { randomUUID as nodeRandomUUID } from 'node:crypto';

export function randomUUID(): string {
  return nodeRandomUUID();
}
