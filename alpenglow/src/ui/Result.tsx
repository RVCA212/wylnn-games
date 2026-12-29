/** The end of a run: the points, what was reached, and what comes next. The best jump goes on behind it. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Result as Outcome } from '../sim/profile';
import type { Tally } from '../sim/session';
import type { RunPlan } from '../world/runs';
import { BigButton, Diamond, Icon, RoundButton, Slant, type IconName } from './parts';
import { RunSign } from './Title';
import { COLORS, EVEN, LOUD, points } from './theme';

export interface ResultProps {
  insets: Insets;
  width: number;
  run: RunPlan;
  outcome: Outcome;
  tally: Tally;
  /** The place on the list of all players, once it is known. */
  place: number | null;
  /** The next run is open. */
  hasNext: boolean;
  /** The name of the jump that goes on behind the panel. */
  jump: string;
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

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${name}: ${value}`}>
      <Text style={[LOUD, EVEN, styles.factValue]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.factName}>{name}</Text>
    </View>
  );
}

export function Result({ insets, width, run, outcome, tally, place, hasNext, jump, onAgain, onNext, onRuns, onStar, onCover }: ResultProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  const score = useCount(outcome.score);
  const narrow = width < 350;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {jump ? (
        <Animated.View style={[styles.jump, { top: insets.top + 12, left: insets.left + 14, opacity: come }]} pointerEvents="none">
          <Slant color={COLORS.navy} height={34} pad={6}>
            <View style={styles.jumpInside}>
              <Icon name="play" size={14} color={COLORS.yellow} />
              <Text style={[LOUD, styles.jumpText]} numberOfLines={1}>
                {jump.toUpperCase()}
              </Text>
            </View>
          </Slant>
        </Animated.View>
      ) : null}
      <Animated.View onLayout={(event) => onCover(event.nativeEvent.layout.height)} style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingLeft: insets.left + 14, paddingRight: insets.right + 14, opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] }]} testID="result">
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
              {place ? <Text style={[styles.small, EVEN]}>{`No. ${points(place)} overall`}</Text> : null}
            </View>
          </View>
          <View style={styles.facts}>
            <Fact name="Gates" value={`${tally.gates}/${tally.gatesInAll}`} />
            <Fact name="Best trick" value={tally.best ? points(tally.bestPoints) : '–'} />
            <Fact name="Longest air" value={`${tally.air.toFixed(1)} s`} />
            <Fact name="Top speed" value={`${Math.round(tally.fastest * 3.6)} km/h`} />
          </View>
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
  jump: { position: 'absolute', maxWidth: '72%' },
  jumpInside: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  jumpText: { fontSize: 17, lineHeight: 22 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 520, marginHorizontal: 'auto' },
  card: { borderRadius: 20, padding: 16, gap: 12, backgroundColor: COLORS.panel },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headText: { flexShrink: 1 },
  headSide: { alignItems: 'flex-end', gap: 6 },
  runName: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  run: { flexShrink: 1, color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  score: { fontSize: 52, lineHeight: 60, letterSpacing: -1 },
  scoreNarrow: { fontSize: 42, lineHeight: 50 },
  record: { fontSize: 17, lineHeight: 22, color: COLORS.navy },
  small: { color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  facts: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.line },
  fact: { alignItems: 'flex-start' },
  factValue: { fontSize: 18, lineHeight: 23 },
  factName: { color: COLORS.quiet, fontSize: 12, lineHeight: 16, fontWeight: '600' },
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
