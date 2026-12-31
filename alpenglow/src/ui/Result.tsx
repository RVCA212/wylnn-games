/** The end of a run: the points, what was reached, and what comes next. The rider at the finish is behind it. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { Insets, LeaderboardEntry } from '@wylnn/sdk';
import type { Result as Outcome } from '../sim/profile';
import type { Tally } from '../sim/session';
import type { RunPlan } from '../world/runs';
import { BigButton, Diamond, Fact, Heading, Icon, RoundButton, Slant, type IconName } from './parts';
import { Row } from './Ranks';
import { RunSign } from './Title';
import { COLORS, EVEN, LOUD, points } from './theme';

export interface ResultProps {
  insets: Insets;
  width: number;
  height: number;
  run: RunPlan;
  outcome: Outcome;
  tally: Tally;
  /** The player on the list of all players, between the riders before and after, once it is known. */
  riders: LeaderboardEntry[];
  /** The next run is open. */
  hasNext: boolean;
  onAgain: () => void;
  onNext: () => void;
  onRuns: () => void;
  /** A goal lights up. */
  onStar: () => void;
  /** Tells how high the panel is, in points, for the camera behind it. */
  onCover: (high: number) => void;
}

const COUNT_TIME = 900;
const OPENED: Record<Outcome['opened'][number]['kind'], { icon: IconName; word: string }> = {
  run: { icon: 'peaks', word: 'New run' },
  jacket: { icon: 'jacket', word: 'New jacket' },
  board: { icon: 'board', word: 'New board' },
};

/** The number runs up to what was reached. */
function useCount(goal: number): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const from = Date.now();
    let frame = 0;
    const next = (): void => {
      const t = Math.min(1, (Date.now() - from) / COUNT_TIME);
      setShown(Math.round((goal * (1 - (1 - t) ** 3)) / 10) * 10);
      if (t < 1) frame = requestAnimationFrame(next);
      else setShown(goal);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [goal]);
  return shown;
}

function Goal({ goal, wait, onStar }: { goal: Outcome['goals'][number]; wait: number; onStar: () => void }) {
  const [size] = useState(() => new Animated.Value(goal.fresh ? 0 : 1));
  const [lit, setLit] = useState(!goal.fresh);
  useEffect(() => {
    if (!goal.fresh) return undefined;
    const timer = setTimeout(() => {
      setLit(true);
      size.setValue(2.6);
      Animated.spring(size, { toValue: 1, friction: 5, tension: 130, useNativeDriver: true }).start();
      onStar();
    }, wait);
    return () => clearTimeout(timer);
  }, [goal.fresh, onStar, size, wait]);
  const full = goal.done && lit;
  return (
    <View style={styles.goal} accessible accessibilityLabel={`${goal.text}${goal.done ? ', done' : ''}`}>
      <Animated.View style={lit ? { transform: [{ scale: size }] } : null}>
        <Diamond look={full ? 'full' : 'open'} size={20} />
      </Animated.View>
      <Text style={[styles.goalText, full && styles.goalDone]} numberOfLines={1}>
        {goal.text}
      </Text>
      {goal.done && !goal.now ? <Icon name="check" size={16} color={COLORS.quiet} /> : null}
    </View>
  );
}

/** It comes later than the panel and stands on top of it, so nothing that is read already moves. */
function Riders({ riders, short }: { riders: LeaderboardEntry[]; short: boolean }) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 300, useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  return (
    <Animated.View style={[styles.card, styles.riders, short && styles.ridersShort, { opacity: come }]} testID="riders">
      {short ? null : <Heading>Best riders</Heading>}
      {riders.map((entry) => (
        <Row key={entry.rank} entry={entry} style={[styles.rider, short && styles.riderShort]} />
      ))}
    </Animated.View>
  );
}

export function Result({ insets, width, height, run, outcome, tally, riders, hasNext, onAgain, onNext, onRuns, onStar, onCover }: ResultProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  const score = useCount(outcome.score);
  const narrow = width < 350;
  const tall = height - insets.top - insets.bottom;
  const short = tall < 700;
  // Wylnn's pause button stays free. What the ride opened takes the room of the facts on a short phone, and of the best trick on the shortest.
  const room = outcome.opened.length > 0 ? tall : Infinity;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View onLayout={(event) => onCover(event.nativeEvent.layout.height)} style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingLeft: insets.left + 14, paddingRight: insets.right + 14, opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] }]} testID="result">
        {riders.length > 0 ? <Riders riders={riders} short={short} /> : null}
        <View style={styles.card}>
          <View style={styles.head}>
            <View style={styles.headText}>
              <View style={styles.runName}>
                <RunSign run={run} size={22} />
                <Text style={styles.run} numberOfLines={1}>
                  {run.name}
                </Text>
              </View>
              <Text style={[LOUD, EVEN, styles.score, narrow && styles.scoreNarrow]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="result-score">
                {points(score)}
              </Text>
            </View>
            <View style={styles.headSide}>
              {outcome.record ? (
                <Slant color={COLORS.yellow} height={30} pad={6}>
                  <Text style={[LOUD, styles.record]}>NEW BEST</Text>
                </Slant>
              ) : (
                <Text style={[styles.small, EVEN]}>{`Best ${points(outcome.before)}`}</Text>
              )}
            </View>
          </View>
          {tally.best && room >= 600 ? (
            <View style={styles.trick} accessible accessibilityLabel={`Best trick: ${tally.best.name}, ${points(tally.bestPoints)} points`} testID="best-trick">
              <View style={styles.trickText}>
                <Text style={styles.small}>Best trick</Text>
                <Text style={[LOUD, styles.trickName]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {tally.best.name}
                </Text>
              </View>
              <Text style={[LOUD, EVEN, styles.trickPoints]}>{`+${points(tally.bestPoints)}`}</Text>
            </View>
          ) : null}
          {room >= 700 ? (
            <View style={styles.facts}>
              <Fact name="Gates" value={`${tally.gates}/${tally.gatesInAll}`} />
              <Fact name="Longest air" value={`${tally.air.toFixed(1)} s`} />
              <Fact name="Top speed" value={`${Math.round(tally.fastest * 3.6)} km/h`} />
            </View>
          ) : null}
          <View style={styles.goals}>
            {outcome.goals.map((goal, i) => (
              <Goal key={goal.text} goal={goal} wait={COUNT_TIME + outcome.goals.slice(0, i).filter(({ fresh }) => fresh).length * 330} onStar={onStar} />
            ))}
          </View>
          {outcome.opened.length > 0 ? (
            <View style={styles.opened}>
              <Text style={[LOUD, styles.openedWord]}>NEW</Text>
              {outcome.opened.map(({ kind, name }) => (
                <View key={kind + name} style={styles.chip} accessible accessibilityLabel={`${OPENED[kind].word}: ${name}`}>
                  <Icon name={OPENED[kind].icon} size={18} color={COLORS.navy} />
                  <Text style={styles.chipText} numberOfLines={1}>
                    {name}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        <View style={styles.buttons}>
          <RoundButton icon="menu" label="All runs" testID="runs" size={56} onPress={onRuns} />
          <BigButton label="AGAIN" icon={narrow && hasNext ? undefined : 'again'} testID="again" loud={!hasNext} size={narrow ? 18 : 21} onPress={onAgain} />
          {hasNext ? <BigButton label="NEXT" testID="next" size={narrow ? 18 : 21} onPress={onNext} /> : null}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 520, marginHorizontal: 'auto' },
  card: { borderRadius: 20, padding: 16, gap: 12, backgroundColor: COLORS.panel },
  riders: { paddingVertical: 10, gap: 0 },
  ridersShort: { paddingVertical: 6 },
  rider: { minHeight: 28, borderBottomWidth: 0 },
  riderShort: { minHeight: 24 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headText: { flexShrink: 1 },
  headSide: { alignItems: 'flex-end', gap: 6 },
  runName: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  run: { flexShrink: 1, color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  score: { fontSize: 52, lineHeight: 60, letterSpacing: -1 },
  scoreNarrow: { fontSize: 42, lineHeight: 50 },
  record: { fontSize: 17, lineHeight: 22, color: COLORS.navy },
  small: { color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  trick: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
  trickText: { flexShrink: 1 },
  trickName: { fontSize: 19, lineHeight: 25 },
  trickPoints: { fontSize: 19, lineHeight: 25, color: COLORS.yellow },
  facts: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.line },
  goals: { gap: 8 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  goalText: { flexShrink: 1, color: COLORS.quiet, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  goalDone: { color: COLORS.white },
  opened: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  openedWord: { marginRight: 3, color: COLORS.yellow, fontSize: 16, lineHeight: 21 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 9, borderRadius: 9, backgroundColor: COLORS.yellow },
  chipText: { color: COLORS.navy, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
