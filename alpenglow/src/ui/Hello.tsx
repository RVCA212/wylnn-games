/** The first picture, while the mountain is on its way: the run that comes, and how far down it the loading is. */
import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import hello from '../../assets/hello.jpg';
import fade from '../../assets/ui/fade.png';
import type { Profile } from '../sim/profile';
import { descentOf, type RunPlan } from '../world/runs';
import { Name, RunSign, factsOf } from './Title';
import { COLORS, LOUD } from './theme';
import { Way } from './Way';

/** One of them each time, the most important ones for the first rides. */
const TIPS = [
  'Hold the button on a jump\nto grab the board.',
  'Hold it and slide down to flip.\nLet go when you see the snow.',
  'Slide the dial in the air to spin.',
  'Hold the button and slide up\nfor a front flip.',
  'Flip and slide the dial for a cork.\nLet go of both to land it.',
  'Hold the button on the snow to go faster.',
  'Hold the button and slide aside\nfor another grab.',
  'Gates and tricks in a row\nare worth up to three times as much.',
] as const;

const HIGH = 74;
/** Milliseconds until the picture has made way for the mountain. */
const LEAVES = 520;

export interface HelloProps {
  insets: Insets;
  width: number;
  profile: Profile;
  run: RunPlan;
  /** 0 to 1. `null` when this phone cannot show the mountain. */
  done: number | null;
  /** The mountain is there. */
  over: boolean;
  onGone: () => void;
}

export function Hello({ insets, width, profile, run, done, over, onGone }: HelloProps) {
  const [at] = useState(() => new Animated.Value(0));
  const [near] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  const tip = TIPS[profile.rides % TIPS.length]!;
  const { points, jumps } = useMemo(() => descentOf(run), [run]);

  useEffect(() => {
    // Until the graphics chip answers there is nothing to count: the rider is on the way already.
    const go = Animated.timing(at, done ? { toValue: done, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true } : { toValue: 0.24, duration: 2600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    go.start();
    return () => go.stop();
  }, [at, done]);
  useEffect(() => {
    const go = Animated.timing(near, { toValue: 1, duration: 14000, easing: Easing.out(Easing.quad), useNativeDriver: true });
    go.start();
    return () => go.stop();
  }, [near]);
  useEffect(() => {
    if (!over) return undefined;
    const go = Animated.timing(shown, { toValue: 0, duration: LEAVES, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    go.start(({ finished }) => {
      if (finished) onGone();
    });
    return () => go.stop();
  }, [onGone, over, shown]);

  const side = 24;
  const wide = Math.min(width - insets.left - insets.right, 520) - 2 * side;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.hello, { opacity: shown }]} pointerEvents={over ? 'none' : 'auto'} testID="hello">
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: near.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }) }] }]}>
        <Image source={hello} style={styles.picture} resizeMode="cover" fadeDuration={0} />
      </Animated.View>
      <Image source={fade} style={styles.shade} resizeMode="stretch" fadeDuration={0} />
      <Name insets={insets} />
      {/* The words go first: the card of the run comes at the same place. */}
      <Animated.View style={[styles.foot, { bottom: Math.max(insets.bottom, 12) + 22, width: wide, opacity: shown.interpolate({ inputRange: [0.6, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        {done === null ? (
          <Text style={styles.sorry}>Alpenglow needs a phone that can draw in 3D with WebGPU, and this one cannot.</Text>
        ) : (
          <>
            <View style={styles.run}>
              <RunSign run={run} size={30} />
              <View style={styles.runTexts}>
                <Text style={[LOUD, styles.runName]} numberOfLines={1}>
                  {run.name}
                </Text>
                <Text style={styles.facts}>{factsOf(run)}</Text>
              </View>
            </View>
            <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
              <Way points={points} marks={jumps} width={wide} height={HIGH} at={at} />
            </View>
            <Text style={styles.tip}>{tip}</Text>
          </>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hello: { overflow: 'hidden', backgroundColor: COLORS.dusk },
  picture: { width: '100%', height: '100%' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 430, tintColor: 'rgba(16, 20, 48, 0.86)' },
  foot: { position: 'absolute', alignSelf: 'center', gap: 16 },
  run: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  runTexts: { flexShrink: 1 },
  runName: { fontSize: 25, lineHeight: 30 },
  facts: { color: COLORS.ice, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  tip: { minHeight: 44, color: COLORS.white, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  sorry: { color: COLORS.white, fontSize: 18, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
});
