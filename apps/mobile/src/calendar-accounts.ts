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
import { accountName, type AccountListItem, type Invitation, type Invitee } from '@kairos/ui';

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

/**
 * What Settings' calendar rows say after a mirrored calendar's name (owner, 2026-09-30, #385).
 *
 * `Apple` where Accounts says `iCloud`: the owner's word for the bracket. `null` for a calendar
 * with no account, and — as `calendarAccount` — while `/v1/connections` has not answered.
 */
const PROVIDER: Record<AccountListItem['provider'], string> = {
  google: 'Google',
  microsoft: 'Outlook',
  caldav: 'Apple',
};

export function calendarProvider(
  calendar: { connectionId?: string },
  accounts: readonly AccountListItem[],
): string | null {
  const account = accounts.find((it) => it.id === calendar.connectionId);
  return calendar.connectionId === undefined || account === undefined
    ? null
    : PROVIDER[account.provider];
}

/**
 * Whether an event in `calendar` can invite anybody (FR-8, #308).
 *
 * Only where someone will actually send the invitation: #161 routes it through the provider, and
 * only Google's side is wired, so a Kairos-only calendar or an iCloud or Outlook one has nobody to
 * send it. Not a calendar the provider only lets us read. And not **somebody else's meeting**:
 * only an organiser can change who is invited, so an event whose organiser is another address is
 * one this person was invited to, not one they can invite to.
 *
 * `false` while `/v1/connections` has not answered — the row appears once it is sure.
 */
export function canInvite(
  calendar: { connectionId?: string; writable: boolean } | undefined,
  accounts: readonly AccountListItem[],
  organiser: string | undefined,
): boolean {
  if (calendar === undefined || !calendar.writable || calendar.connectionId === undefined) {
    return false;
  }
  const account = accounts.find((it) => it.id === calendar.connectionId);
  if (account?.provider !== 'google') return false;
  return organiser === undefined || organiser.toLowerCase() === account.email?.toLowerCase();
}

/**
 * Whether `event` is an invitation this account can answer, and its own row on it if so.
 *
 * Somebody else's meeting (`canInvite`'s other half), on a calendar Kairos may write, mirrored
 * from an account that sends replies: Google and Outlook (#486; iCloud replies aren't sent yet).
 * The account's own address has to be on the list: that row is the reply. `null` while
 * `/v1/connections` has not answered.
 */
export function invitationFor(
  calendar: { connectionId?: string; writable: boolean } | undefined,
  accounts: readonly AccountListItem[],
  event: { organiser?: string; invitees?: readonly Invitee[] },
): Invitation | null {
  if (calendar === undefined || !calendar.writable || calendar.connectionId === undefined) {
    return null;
  }
  const account = accounts.find((it) => it.id === calendar.connectionId);
  if (account === undefined || account.provider === 'caldav' || account.email === null) return null;
  const address = account.email.toLowerCase();
  if (event.organiser === undefined || event.organiser.toLowerCase() === address) return null;
  const mine = event.invitees?.find((it) => it.email.toLowerCase() === address);
  return mine === undefined ? null : { ...mine, canPropose: account.provider === 'microsoft' };
}
