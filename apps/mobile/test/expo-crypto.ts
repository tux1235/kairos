/**
 * `expo-crypto` in the harness — Node's own generator, which is the same one it wraps.
 *
 * A native module, so it is stubbed for the same reason as the other six: on a device it reaches
 * the platform's CSPRNG, and there is no platform here. What it substitutes is only the *source*
 * of the id, never what the store does with it — a save that mints no id, or reuses one, still
 * fails a test.
 */
import {
  createHash,
  randomFillSync,
  randomUUID as nodeRandomUUID,
} from 'node:crypto';

export function randomUUID(): string {
  return nodeRandomUUID();
}

export enum CryptoDigestAlgorithm {
  SHA256 = 'SHA-256',
}

export function getRandomValues<T extends Uint8Array | Uint16Array | Uint32Array>(typedArray: T): T {
  randomFillSync(typedArray);
  return typedArray;
}

export async function digest(
  algorithm: CryptoDigestAlgorithm,
  data: ArrayBufferView,
): Promise<ArrayBuffer> {
  if (algorithm !== CryptoDigestAlgorithm.SHA256) throw new Error(`stub: ${algorithm}`);
  const bytes = createHash('sha256')
    .update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    .digest();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
