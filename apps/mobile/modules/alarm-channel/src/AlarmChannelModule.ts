import { requireOptionalNativeModule } from 'expo';

/**
 * The native side of the alarm channel — Android only, and absent everywhere else.
 *
 * `requireOptionalNativeModule` rather than `requireNativeModule`: this module declares Android
 * alone, so on iOS and in a browser there is nothing to bind and the required form would throw
 * at import time on a target that never calls it. `null` is the honest answer there, and the one
 * caller already asks `Platform.OS` before it gets this far.
 */
export interface AlarmChannelModule {
  /** Create the channel if the phone has not got one, with the phone's own alarm sound. */
  ensureAlarmChannel: (channelId: string, name: string) => Promise<void>;
}

export default requireOptionalNativeModule<AlarmChannelModule>('AlarmChannel');
