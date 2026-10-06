import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import grain from '../../assets/grain.png';
import { useTheme } from '../theme';
import { blend } from '../tokens';

/**
 * The stock's own grain, laid over everything printed on it: the comps' fine noise, multiplied
 * into the paper by day and screened onto the black stock at night. It carries nothing, takes no
 * touch and hides from readers; it is why the ground reads as paper rather than a flat fill.
 *
 * Laid once over the app's shell and once inside every sheet, because a sheet is its own window.
 */
export function Grain() {
  const { scheme } = useTheme();
  const look = GRAIN[scheme];
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { mixBlendMode: blend[scheme] }]}
    >
      <Image
        source={SOURCE}
        resizeMode="repeat"
        // Sized outright: the web target otherwise sizes an image to its asset (128dp) and the
        // tile covers one corner.
        style={[styles.tile, { opacity: look.opacity, tintColor: look.tint }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});

/** The comps' noise colour and its effective strength (the filter's alpha times the layer's). */
const GRAIN = {
  light: { tint: '#807A73', opacity: 0.035 },
  dark: { tint: '#99949E', opacity: 0.055 },
} as const;

/** Metro hands an asset id; Vite, in the tests, hands a URL. */
const SOURCE: ImageSourcePropType =
  typeof grain === 'string' ? { uri: grain } : (grain as ImageSourcePropType);
