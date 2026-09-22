/**
 * Where a calendar came from, for the two screens that list calendars (#250, FR-2, NFR-6).
 *
 * Two calendars with one name are two identical rows, and the screens that draw them say which
 * account each belongs to in order to tell them apart. Only `packages/ui` knows *when* to say it
 * (`repeatedNames`); this is *what* to say.
 *
 * **The join is the client's because the wire leaves it that way.** A replicated `calendar` row
 * carries `account_connection_id` and nothing else about its account: `account_connection` holds
 * OAuth tokens and is deliberately in no sync stream (`infra/powersync/sync-streams.yaml`, SSD
 * §12.2). The addresses arrive over `/v1/connections` instead, which is `AccountsProvider` — and
 * is why that provider sits above the board rather than inside Settings.
 */
import { accountName, type AccountListItem } from '@kairos/ui';

/** What the account's own calendars are called when one has to be told from a mirrored one. */
const OWN = 'Kairos';

/**
 * The words for a calendar's provenance, or `null` when there are none to be sure of.
 *
 * `null` is not a failure state to design around — it is the honest answer while
 * `/v1/connections` has not replied, or on a signed-out device that is still holding an account's
 * calendars (#106). Claiming `Kairos` there would be wrong about a calendar that plainly belongs
 * to an account, and naming a provider would be a guess. The row simply says nothing extra until
 * the answer arrives, and says it from then on.
 */
export function calendarAccount(
  calendar: { connectionId?: string },
  accounts: readonly AccountListItem[],
): string | null {
  if (calendar.connectionId === undefined) return OWN;
  const account = accounts.find((it) => it.id === calendar.connectionId);
  return account === undefined ? null : accountName(account);
}
