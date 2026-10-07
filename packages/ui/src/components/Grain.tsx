import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import grain from '../../assets/grain.png';
import { useTheme } from '../theme';
import { blend } from '../tokens';

/**
 * The paper's own grain, laid over everything printed on it: the comps' fine noise, multiplied
 * into the paper. It carries nothing, takes no touch and hides from readers; it is why the ground
 * reads as paper rather than a flat fill. The black stock carries none.
 *
 * Laid once over the app's shell and once inside every sheet, because a sheet is its own window.
 */
export function Grain() {
  const { scheme } = useTheme();
  // Black stock is solid (owner, 2026-10-07, #529): grain screened onto black only lightens it,
  // and that was the chalk.
  if (scheme === 'dark') return null;
  const look = GRAIN.light;
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { mixBlendMode: blend.light }]}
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
} as const;

/** Metro hands an asset id; Vite, in the tests, hands a URL. */
const SOURCE: ImageSourcePropType =
  typeof grain === 'string' ? { uri: grain } : (grain as ImageSourcePropType);
