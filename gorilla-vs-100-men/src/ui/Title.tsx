/** The first screen: the name of the game at the left, and him in front of the hundred at the right. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { timeText, type Profile } from '../sim/profile';
import { MEN } from '../sim/crowd';
import { BigButton, Rule, Word } from './parts';
import { COLORS } from './theme';

/** The name of the game. `high` is the height of the screen. */
export function Name({ high }: { high: number }) {
  const k = Math.min(1.5, high / 390);
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="100 Men versus Gorilla" pointerEvents="none">
      <View style={styles.row}>
        <Word text="100 MEN" size={50 * k} face="heavy" color={COLORS.cream} />
        <Word text="VS" size={23 * k} face="heavy" color={COLORS.orange} style={{ marginLeft: 11 * k, marginBottom: 1 * k }} />
      </View>
      <Word text="GORILLA" size={72 * k} face="heavy" color={COLORS.orange} style={{ marginTop: 11 * k }} />
      <Rule wide={232 * k} style={{ marginTop: 13 * k }} />
    </View>
  );
}

export interface TitleProps {
  insets: Insets;
  height: number;
  profile: Profile;
  /** The picture before it is still going. */
  late: boolean;
  onStart: () => void;
  onRanks: () => void;
  onSettings: () => void;
}

export function Title({ insets, height, profile, late, onStart, onRanks, onSettings }: TitleProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 420, delay: late ? 200 : 0, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  const k = Math.min(1.5, height / 390);
  const { best } = profile;
  const line = best ? (best.men >= MEN ? `Your best: all 100 in ${timeText(best.millis)}` : `Your best: ${best.men} of 100 men`) : 'One gorilla. One hundred men. No rules.';
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="title">
      <Animated.View pointerEvents="box-none" style={[styles.side, { left: Math.max(insets.left, 14) + 26 * k, opacity: come, transform: [{ translateX: come.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }] }]}>
        <Name high={height} />
        <Word text={line} size={11.5 * Math.min(k, 1.2)} color={COLORS.cream} style={{ marginTop: 12 * k }} testID="best" />
        <View style={[styles.menu, { marginTop: 22 * k }]}>
          <BigButton label="Fight" testID="start" loud wide={190} onPress={onStart} style={styles.start} />
        </View>
        <View style={[styles.menu, { marginTop: 12 * k }]}>
          <BigButton label="Leaderboard" testID="ranks" size={12} height={42} onPress={onRanks} />
          <BigButton label="Settings" testID="settings" size={12} height={42} onPress={onSettings} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  menu: { flexDirection: 'row', gap: 12 },
  start: { marginLeft: 4 },
});
