/** The first picture, while the mountain is on its way. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import hello from '../../assets/hello.jpg';
import fade from '../../assets/ui/fade.png';
import type { Profile } from '../sim/profile';
import { NARROW } from './parts';
import { Name } from './Title';
import { COLORS } from './theme';

/** One of them each time, the most important ones for the first rides. */
const TIPS = [
  'Push the stick left or right to turn.\nIn the middle you go straight.',
  'Tap at the lip to jump. Tap again\nwhen the ring closes: that is speed.',
  'Left are the big ramps.\nRight are the cliffs.',
  'The straightest way down\ngoes through the trees.',
  'A wide turn keeps your speed.\nA sharp one costs it.',
  'Your best ride comes back\nas a ghost. Beat it.',
  'Too early on the button\ncosts more than too late.',
] as const;

/** Milliseconds until the picture has made way for the mountain. */
const LEAVES = 480;

export interface HelloProps {
  insets: Insets;
  width: number;
  profile: Profile;
  /** 0 to 1. `null` when this phone cannot show the mountain. */
  done: number | null;
  /** The mountain is there. */
  over: boolean;
  onGone: () => void;
}

export function Hello({ insets, width, profile, done, over, onGone }: HelloProps) {
  const [at] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  const tip = TIPS[profile.rides % TIPS.length]!;

  useEffect(() => {
    // Until the graphics chip answers there is nothing to count: the line runs on its own.
    const go = Animated.timing(at, done ? { toValue: done, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true } : { toValue: 0.24, duration: 2600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    go.start();
    return () => go.stop();
  }, [at, done]);
  useEffect(() => {
    if (!over) return undefined;
    const go = Animated.timing(shown, { toValue: 0, duration: LEAVES, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    go.start(({ finished }) => {
      if (finished) onGone();
    });
    return () => go.stop();
  }, [onGone, over, shown]);

  const wide = Math.min(width - insets.left - insets.right, 520) - 40;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.hello, { opacity: shown }]} pointerEvents={over ? 'none' : 'auto'} testID="hello">
      <Image source={hello} style={styles.picture} resizeMode="cover" fadeDuration={0} />
      <Image source={fade} style={styles.shade} resizeMode="stretch" fadeDuration={0} />
      <Name insets={insets} width={width} />
      <View style={[styles.foot, { bottom: Math.max(insets.bottom, 12) + 24, width: wide }]}>
        {done === null ? (
          <Text style={styles.sorry}>Fall Line needs a phone that can draw in 3D with WebGPU, and this one cannot.</Text>
        ) : (
          <>
            <Text style={styles.tip}>{tip}</Text>
            <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
              <Animated.View style={[styles.bar, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-wide, 0] }) }] }]} />
            </View>
          </>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hello: { overflow: 'hidden', backgroundColor: COLORS.dawn },
  picture: { width: '100%', height: '100%' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 300, tintColor: 'rgba(26, 26, 46, 0.82)' },
  foot: { position: 'absolute', alignSelf: 'center', gap: 18 },
  tip: { ...NARROW, color: COLORS.white, fontSize: 23, lineHeight: 29 },
  // Slanted like all the plates of the game.
  track: { height: 10, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.28)', transform: [{ skewX: '-12deg' }] },
  bar: { width: '100%', height: '100%', backgroundColor: COLORS.orange },
  sorry: { ...NARROW, color: COLORS.white, fontSize: 19, lineHeight: 25 },
});
