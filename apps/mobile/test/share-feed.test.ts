/**
 * A feed's link is shared as text, never as a URL iOS can hand to Apple Calendar (#593).
 */
import { Share } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareFeedLink } from '../src/share-feed';

afterEach(() => vi.restoreAllMocks());

describe('shareFeedLink', () => {
  it('shares the link as a message, with no url', () => {
    const share = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });

    shareFeedLink('https://api.example/v1/feeds/tok.ics');

    expect(share).toHaveBeenCalledWith({ message: 'https://api.example/v1/feeds/tok.ics' });
  });
});
