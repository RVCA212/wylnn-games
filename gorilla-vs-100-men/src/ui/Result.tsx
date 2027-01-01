/** After the fight: how many men, how long, and what next. It lies at the left, and he, or what is left of him, is at the right. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { MEN } from '../sim/crowd';
import { timeText, type Score } from '../sim/profile';
import { BigButton, Rule, Word } from './parts';
import { COLORS } from './theme';

export interface Ending {
  score: Score;
  won: boolean;
  /** This was the best fight so far. */
  record: boolean;
  best: Score | null;
}

interface ResultProps {
  insets: Insets;
  height: number;
  ending: Ending;
  /** His place in the list of all players, when it is known. */
  rank: number | null;
  onAgain: () => void;
  onRanks: () => void;
  onHome: () => void;
}

export function Result({ insets, height, ending, rank, onAgain, onRanks, onHome }: ResultProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  const { score, won, record, best } = ending;
  const k = Math.min(1.5, height / 390);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="result">
      <Animated.View style={[styles.side, { paddingLeft: Math.max(insets.left, 14) + 24 * k, opacity: come, transform: [{ translateX: come.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }] }]} pointerEvents="box-none">
        <Word text={won ? 'THE GORILLA WINS' : 'THE MEN WIN'} size={30 * k} face="heavy" color={won ? COLORS.orange : COLORS.cream} />
        <Rule wide={268 * k} style={{ marginTop: 11 * k }} />
        <View style={[styles.row, { marginTop: 14 * k }]}>
          <Word text={String(score.men)} size={66 * k} face="heavy" color={COLORS.cream} testID="men" />
          <View style={{ marginLeft: 14 * k, gap: 9 * k }}>
            <Word text={won ? 'men. All of them.' : `of ${MEN} men knocked out`} size={13 * k} />
            <Word text={`in ${timeText(score.millis)}`} size={13 * k} color={COLORS.amber} testID="time" />
          </View>
        </View>
        <View style={[styles.row, { marginTop: 13 * k, minHeight: 13 * k }]}>
          <Word text={record ? 'Your best fight so far!' : !best ? 'Nobody even fell over.' : `Your best: ${best.men >= MEN ? `all in ${timeText(best.millis)}` : `${best.men} men`}`} size={11.5 * k} color={record ? COLORS.amber : COLORS.cream} testID="best" />
          {rank ? <Word text={`Place ${rank} of all players`} size={11.5 * k} style={{ marginLeft: 20 * k }} testID="rank" /> : null}
        </View>
        <View style={[styles.menu, { marginTop: 20 * k }]}>
          <BigButton label="Again" testID="again" loud wide={160} onPress={onAgain} style={styles.start} />
          <BigButton label="Leaderboard" testID="ranks" size={12} height={58} onPress={onRanks} />
          <BigButton label="Home" testID="home" size={12} height={58} onPress={onHome} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center' },
  menu: { flexDirection: 'row', gap: 12 },
  start: { marginLeft: 4 },
});
