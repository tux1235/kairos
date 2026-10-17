/**
 * The tab tutorials (#609; owner, through Impeccable `shape`, 2026-10-17): which ones this device
 * has seen, and when a tab shows its own.
 *
 * **It gates nothing.** Until the device answers, nothing is due, so a slow read costs a
 * tutorial a moment's wait and never holds up the board. A screen with no provider above it (a
 * test that is not about tutorials) never shows one, which is why the context's default is not
 * an error the way `useSettings`'s is.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_TUTORIALS, TutorialSheet, useOpenSheetCount } from '@kairos/ui';
import { NONE_SEEN, readSeenTutorials, writeSeenTutorials } from './tutorial-storage';
import type { SeenTutorials, TutorialTab } from './tutorial-storage';

interface TutorialStore {
  /** `null` until the device has answered. */
  seen: SeenTutorials | null;
  markSeen: (tab: TutorialTab) => void;
  /** Settings' Show tutorials again: every tab shows its own the next time it is opened. */
  showAgain: () => void;
}

const TutorialContext = createContext<TutorialStore | null>(null);

export interface TutorialProviderProps {
  children: ReactNode;
  /** Overrides the device's copy. Only tests pass it. */
  initial?: SeenTutorials;
}

export function TutorialProvider({ children, initial }: TutorialProviderProps) {
  const [seen, setSeen] = useState<SeenTutorials | null>(initial ?? null);

  useEffect(() => {
    if (initial !== undefined) return;
    let cancelled = false;
    void readSeenTutorials().then((stored) => {
      if (!cancelled) setSeen(stored);
    });
    return () => {
      cancelled = true;
    };
    // Read once, on mount, as `SettingsProvider` reads its own.
  }, []);

  const markSeen = useCallback((tab: TutorialTab) => {
    setSeen((current) => {
      const next = { ...(current ?? NONE_SEEN), [tab]: true };
      void writeSeenTutorials(next);
      return next;
    });
  }, []);

  const showAgain = useCallback(() => {
    setSeen(NONE_SEEN);
    void writeSeenTutorials(NONE_SEEN);
  }, []);

  return (
    <TutorialContext.Provider value={{ seen, markSeen, showAgain }}>
      {children}
    </TutorialContext.Provider>
  );
}

/** Settings' way back to the tutorials. `null` outside the provider. */
export function useTutorials(): TutorialStore | null {
  return useContext(TutorialContext);
}

/**
 * A tab's tutorial: the sheet to draw, and whether it is open.
 *
 * It opens once every one of these holds: this device has not seen it, the tab is the one in
 * front, the tab has drawn its own content (`ready`), and **no other sheet is open**, so it never
 * lands on top of the radar, the editor or a sign-in. Once open it stays until it is closed,
 * however it is closed, and closing it is what marks it seen.
 */
export function useTabTutorial(
  tab: TutorialTab,
  ready: boolean,
): { open: boolean; sheet: ReactElement } {
  const store = useContext(TutorialContext);
  const insets = useSafeAreaInsets();
  const openSheets = useOpenSheetCount();
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const due = store !== null && store.seen !== null && !store.seen[tab];
  useEffect(() => {
    if (!open && due && focused && ready && openSheets === 0) setOpen(true);
  }, [open, due, focused, ready, openSheets]);

  const close = () => {
    setOpen(false);
    store?.markSeen(tab);
  };

  const { title, slides } = TAB_TUTORIALS[tab];
  return {
    open,
    sheet: (
      <TutorialSheet
        visible={open}
        title={title}
        slides={slides}
        onClose={close}
        bottomInset={insets.bottom}
        topInset={insets.top}
      />
    ),
  };
}
