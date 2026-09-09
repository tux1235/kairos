/**
 * A stand-in for the local `alarm-channel` native module, aliased in by `vitest.config.ts`.
 *
 * The module's real entry calls `requireOptionalNativeModule`, which reaches `expo` — and `expo`
 * wants `__DEV__` and a native runtime the moment it is imported, neither of which exists under
 * jsdom. Nine of thirteen suites failed to load on that import alone, for a module none of them
 * calls.
 *
 * `null` is not a convenience here: it is exactly what the real module resolves to on any
 * platform without the native side, which under this harness — `react-native-web`, so
 * `Platform.OS` is `web` — is the platform every test runs on. Creating the channel is Android's
 * alone and stays a device-pass question, the way `vitest.config.ts` says native layout does.
 */
import type { AlarmChannelModule } from '../modules/alarm-channel/src/AlarmChannelModule';

export const AlarmChannel: AlarmChannelModule | null = null;
