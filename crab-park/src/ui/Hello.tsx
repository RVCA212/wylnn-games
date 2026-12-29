/** The first picture, while the park is on its way. */
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import logo from '../../assets/ui/logo.png';
import { COLORS } from './theme';

const LEAVES = 480;

/** `done` from 0 to 1, or `null` when this phone cannot show the park. */
export function Hello({ done, over, height, onGone }: { done: number | null; over: boolean; height: number; onGone: () => void }) {
  const [at] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const go = Animated.timing(at, { toValue: done ?? 0, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true });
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
  const high = Math.min(230, height * 0.56);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.hello, { opacity: shown }]} pointerEvents={over ? 'none' : 'auto'} testID="hello">
      <Image source={logo} style={{ width: high * 0.93, height: high }} resizeMode="contain" fadeDuration={0} accessibilityLabel="Crab Park" />
      {done === null ? (
        <Text style={styles.sorry}>Crab Park needs a phone that can draw in 3D with WebGPU, and this one cannot.</Text>
      ) : (
        <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel="Loading" accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}>
          <Animated.View style={[styles.bar, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-WIDE, 0] }) }] }]} />
        </View>
      )}
    </Animated.View>
  );
}

const WIDE = 220;
const styles = StyleSheet.create({
  hello: { alignItems: 'center', justifyContent: 'center', gap: 26, backgroundColor: COLORS.ink },
  track: { width: WIDE, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: COLORS.ink3 },
  bar: { width: WIDE, height: 6, borderRadius: 3, backgroundColor: COLORS.hot },
  sorry: { maxWidth: 380, color: COLORS.paper, fontSize: 17, lineHeight: 24, fontWeight: '600', textAlign: 'center' },
});
