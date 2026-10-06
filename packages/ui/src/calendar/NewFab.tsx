import { Pressable, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import { useColour } from '../theme';
import { radius } from '../tokens';

export interface NewFabProps {
  onPress: () => void;
}

/**
 * The board's one primary action, as the Week comp prints it (#507): a key-ink pill floating over
 * the grid's trailing corner, the spot pink `+` and `New`. The comp's example sentence after the
 * word was dropped by the owner (2026-10-06). It names itself `New event` to a reader.
 */
export function NewFab({ onPress }: NewFabProps) {
  const colour = useColour();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="New event"
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        { backgroundColor: pressed ? colour.fieldPressed : colour.field },
      ]}
    >
      <Icon name="plus" ink={colour.accentOnField} size={20} weight={2.4} />
      <Text variant="body" numberOfLines={1} style={[styles.word, { color: colour.onField }]}>
        New
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    height: 52,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 20,
    maxWidth: '92%',
    shadowColor: '#141218',
    shadowOpacity: 0.25,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  word: { fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
});
