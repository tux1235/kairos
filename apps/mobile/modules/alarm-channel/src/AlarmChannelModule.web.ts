import type { AlarmChannelModule } from './AlarmChannelModule';

/**
 * A browser has no notification channels, so there is nothing here to be.
 *
 * `null` rather than a no-op object, which is exactly what the Android file resolves to on a
 * platform that has no such native module — one shape for "there is no channel system here".
 */
export default null as AlarmChannelModule | null;
