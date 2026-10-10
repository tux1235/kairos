import { Share } from 'react-native';

/**
 * Hand a published feed's link out through the share sheet (#593).
 *
 * As text on both platforms. Handed to iOS as a `url`, a link to an `.ics` feed is one Apple
 * Calendar offers to subscribe the coordinator's own phone to, and on the device pass that is
 * what pressing it did. As text it is something to send: Messages, Mail and Copy take it, and
 * subscribing stays the recipient's choice. Android's sheet takes text only anyway.
 */
export function shareFeedLink(link: string): void {
  void Share.share({ message: link }).catch(() => {});
}
