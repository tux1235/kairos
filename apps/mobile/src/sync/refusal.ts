/**
 * When a sync connection that is not coming up becomes something to say on screen (#117, NFR-9).
 *
 * **Offline is not it.** A calendar that works offline spends real time disconnected, and
 * Settings already says so, muted, as `Waiting to sync`. What is worth a notice is a connection
 * the account **refuses**, because PowerSync will retry that forever and nothing on the phone will
 * change the answer. Before this, the phone looked exactly as it does when it is merely offline.
 *
 * **A refusal is a `PSYNC_S21…` error, and only the second one in a row counts.** On that code
 * PowerSync invalidates the credentials and asks `fetchCredentials` again, so an expired token
 * recovers on the next attempt. A token the instance cannot verify at all — no matching key, the
 * wrong audience, the two settings #94 took — fails again with fresh credentials, and that is the
 * one said out loud.
 */

/** The part of PowerSync's `SyncStatus` this reads. */
export interface ConnectionStatus {
  connected: boolean;
  downloadError?: Error;
}

/** Whether `error` is the service refusing the session, rather than the network failing. */
export function isRefusal(error: Error | undefined): boolean {
  return error?.message.includes('PSYNC_S21') ?? false;
}

/**
 * A status listener that calls `onRefused` once the account has refused the connection twice in a
 * row, and `onConnected` whenever a connection succeeds.
 *
 * It says so **once** per run of refusals: a dismissed notice does not come back on the next
 * attempt five seconds later. It can be said again only after a connection has worked.
 */
export function watchRefusals(
  onRefused: () => void,
  onConnected: () => void,
): (status: ConnectionStatus) => void {
  let refusals = 0;
  let lastError: Error | undefined;
  let said = false;

  return (status) => {
    if (status.connected) {
      refusals = 0;
      lastError = undefined;
      said = false;
      onConnected();
      return;
    }
    const error = status.downloadError;
    // PowerSync repeats a status with the same error between attempts; only a new error is a new
    // attempt.
    if (error === undefined || error === lastError) return;
    lastError = error;
    refusals = isRefusal(error) ? refusals + 1 : 0;
    if (refusals >= 2 && !said) {
      said = true;
      onRefused();
    }
  };
}
