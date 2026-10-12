/**
 * Settings → Calendar's subscription to a feed (#160, FR-10): what `SubscribeSheet` shows and
 * does. Open, the address, and the sentence for why it did not work — which belongs in the sheet,
 * where the address can be corrected.
 */
import { useCallback, useState } from 'react';
import { useAuth } from './auth/session';
import { subscribeFeed } from './ics-transfer';
import { useNotices } from './notices';

export interface FeedSubscription {
  open: boolean;
  busy: boolean;
  error: string | null;
  /** The address the sheet opens with, when Kairos was opened on a feed's link (#633). */
  initialUrl: string;
  start: (url?: string) => void;
  /** `overlay`: drawn as somebody else's schedule (#655). */
  subscribe: (url: string, overlay: boolean) => Promise<void>;
  dismiss: () => void;
}

const FAILURE = {
  invalid: 'Kairos can’t subscribe to that address. Use one that starts webcal:// or https://.',
  'not-a-feed': 'Nothing at that address is a calendar Kairos can read. Check it and try again.',
  unconfigured: 'This build has no Kairos server to subscribe through.',
  unavailable: 'Kairos can’t reach its server right now. Try again in a moment.',
} as const;

export function useFeedSubscription(): FeedSubscription {
  const auth = useAuth();
  const notices = useNotices();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialUrl, setInitialUrl] = useState('');

  const start = useCallback((url?: string) => {
    setError(null);
    setInitialUrl(url ?? '');
    setOpen(true);
  }, []);

  const dismiss = useCallback(() => setOpen(false), []);

  const subscribe = useCallback(
    async (url: string, overlay: boolean) => {
      setError(null);
      setBusy(true);
      try {
        // A failed read of the device's own storage is no session, the rule `accounts.tsx` keeps.
        const session = await auth.client?.auth.getSession().catch(() => null);
        const token = session?.data.session?.access_token ?? null;
        if (token === null) {
          setError(FAILURE.unavailable);
          return;
        }
        const result = await subscribeFeed(token, url, overlay);
        if (!result.ok) {
          setError(FAILURE[result.reason]);
          return;
        }
        setOpen(false);
        notices.say(`Subscribed to ${result.name}. Its events will appear shortly.`);
      } finally {
        setBusy(false);
      }
    },
    [auth.client, notices],
  );

  return { open, busy, error, initialUrl, start, subscribe, dismiss };
}
