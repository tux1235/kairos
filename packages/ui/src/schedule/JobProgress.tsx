import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { spacing } from '../tokens';

export interface JobProgressProps {
  /** What is happening, in a sentence: `Waiting for the solver.`, `Working · 11 s of about 20.` */
  sentence: string;
  /** 0–1. The share of the solver's time used, not of the work done. */
  progress: number;
}

/**
 * A Schedule Job while the solver has it (#364): one sentence over **the cord**, the accent as a
 * line — the world's own mark for time under tension — drawn across the width as the time budget
 * is used. It is not a bar and has no fill of its own: a hairline track, and the 2dp accent line
 * over it. It steps with each reading; nothing animates between them, because the reading is
 * time spent, and a smooth sweep would claim a precision the solver never reported.
 */
export function JobProgress({ sentence, progress }: JobProgressProps) {
  const colour = useColour();
  const share = Math.min(1, Math.max(0, progress));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={sentence}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      style={styles.frame}
    >
      <Text variant="body" numeric accessibilityLiveRegion="polite">
        {sentence}
      </Text>
      <View style={[styles.track, { backgroundColor: colour.border }]}>
        <View
          testID="job-cord"
          style={[styles.cord, { width: `${share * 100}%`, backgroundColor: colour.accent }]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { gap: spacing.sm, paddingVertical: spacing.md },
  track: { height: 1, justifyContent: 'center' },
  // Centred on the hairline, so the cord sits on its track rather than under it.
  cord: { height: 2 },
});
