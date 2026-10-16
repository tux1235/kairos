import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';

export interface UpButtonProps {
  /** Where it goes: `Month`. Its name to a reader is `Back to Month`. */
  name: string;
  onPress: () => void;
}

/**
 * The way up a level, at the leading end of the masthead's controls (#589): `‹ Month`, drawn as a
 * page's Back is.
 *
 * It takes the room the controls leave it. Where its word doesn't fit there, at a large Text Size
 * or on a narrow phone, it keeps the arrow alone, as a platform's Back drops a title it has no
 * room for (#647). The word pushed the pager's Next arrow off the screen. Its name to a reader is
 * the same either way.
 */
export function UpButton({ name, onPress }: UpButtonProps) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState(0);
  const label = `Back to ${name}`;

  return (
    <View style={styles.room} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      {/* The button with its word, out of sight and unconstrained, to read its natural width.
          Out of the keyboard's way too: hidden from a reader, it was still a Tab stop (#729). */}
      <View aria-hidden pointerEvents="none" style={styles.measure}>
        <View
          style={styles.natural}
          onLayout={(event) => setNatural(event.nativeEvent.layout.width)}
        >
          <Button
            label={name}
            leading="previous"
            variant="plain"
            tabIndex={-1}
            onPress={() => {}}
          />
        </View>
      </View>
      {room > 0 && natural > room ? (
        <Button label={label} icon="previous" variant="plain" onPress={onPress} />
      ) : (
        <Button
          label={name}
          leading="previous"
          variant="plain"
          accessibilityLabel={label}
          onPress={onPress}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Everything the controls leave, with the button at its leading end.
  room: { flex: 1, minWidth: 0, flexDirection: 'row' },
  measure: { position: 'absolute', left: 0, top: 0, width: 1000, opacity: 0 },
  natural: { alignSelf: 'flex-start' },
});
