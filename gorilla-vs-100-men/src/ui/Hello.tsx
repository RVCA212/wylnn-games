/** The first picture, while the jungle is on its way. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { NARROW, Word } from './parts';
import { Name } from './Title';
import { COLORS } from './theme';

/** One of them each time, the most important ones for the first fights. */
const TIPS = [
  'Keep the big button down and he keeps swinging.',
  'When they pull him down, tap as fast as you can.',
  'Every man he knocks out makes him angrier. A full ring means: roar.',
  'Do not stand still. In the open they come one by one.',
  'Throw a man into the crowd, and he takes others down with him.',
  'The fewer men are left, the harder they hit.',
] as const;

/** Milliseconds until the picture has made way for the jungle. */
const LEAVES = 420;

export interface HelloProps {
  insets: Insets;
  width: number;
  height: number;
  fights: number;
  /** 0 to 1. `null` when this phone cannot show the jungle. */
  done: number | null;
  /** The jungle is there. */
  over: boolean;
  onGone: () => void;
}

export function Hello({ insets, width, height, fights, done, over, onGone }: HelloProps) {
  const [at] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    // Until the graphics chip answers there is nothing to count: the line runs on its own.
    const go = Animated.timing(at, done ? { toValue: done, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true } : { toValue: 0.2, duration: 2600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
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
  const k = Math.min(1.5, height / 390);
  const wide = Math.min(width - insets.left - insets.right - 60, 420 * k);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.hello, { opacity: shown }]} pointerEvents={over ? 'none' : 'auto'} testID="hello">
      {/* The words go first, or they would stand between those of the title. */}
      <Animated.View style={[styles.words, { opacity: shown.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }) }]}>
        <Name high={height} />
        {done === null ? (
          <Text style={[styles.sorry, { width: wide }]}>This game needs a phone that can draw in 3D with WebGPU, and this one cannot.</Text>
        ) : (
          <View style={{ width: wide, marginTop: 30 * k, gap: 16 * k, alignItems: 'center' }}>
            <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
              <Animated.View style={[styles.bar, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-wide, 0] }) }] }]} />
            </View>
            <Word text={TIPS[fights % TIPS.length]!} size={11 * k} fit={wide} />
          </View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hello: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.night },
  words: { alignItems: 'center' },
  track: { width: '100%', height: 9, overflow: 'hidden', backgroundColor: COLORS.soft, transform: [{ skewX: '-12deg' }] },
  bar: { width: '100%', height: '100%', backgroundColor: COLORS.orange },
  sorry: { ...NARROW, marginTop: 26, color: COLORS.cream, fontSize: 18, lineHeight: 25, textAlign: 'center' },
});
