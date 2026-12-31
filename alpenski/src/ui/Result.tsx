/** The end of a ride: the points, what was reached, and what comes next. The skier at the finish is behind it. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { STAGES } from '../sim/ground';
import type { Ride } from '../sim/goals';
import type { Result as Outcome } from '../sim/profile';
import type { Tally } from '../sim/session';
import { BigButton, Diamond, Fact, Icon, RoundButton, Slant } from './parts';
import { RideSign } from './Title';
import { COLORS, EVEN, LOUD, points } from './theme';

export interface ResultProps {
  insets: Insets;
  width: number;
  ride: Ride;
  outcome: Outcome;
  tally: Tally;
  /** There is a ride after this one. */
  hasNext: boolean;
  onAgain: () => void;
  onNext: () => void;
  onRides: () => void;
  /** A goal lights up. */
  onStar: () => void;
  /** Tells how high the panel is, in points, for the camera behind it. */
  onCover: (high: number) => void;
}

const COUNT_TIME = 900;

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

export function Result({ insets, width, ride, outcome, tally, hasNext, onAgain, onNext, onRides, onStar, onCover }: ResultProps) {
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
      <Animated.View onLayout={(event) => onCover(event.nativeEvent.layout.height)} style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingLeft: insets.left + 14, paddingRight: insets.right + 14, opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] }]} testID="result">
        <View style={styles.card}>
          <View style={styles.head}>
            <View style={styles.headText}>
              <View style={styles.rideName}>
                <RideSign ride={ride} size={22} />
                <Text style={styles.ride} numberOfLines={1}>
                  {ride.name}
                </Text>
              </View>
              <Text style={[LOUD, EVEN, styles.score, narrow && styles.scoreNarrow]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="result-score">
                {points(score)}
              </Text>
            </View>
            <View style={styles.headSide}>
              {outcome.record ? (
                <Slant color={COLORS.hot} height={30} pad={6}>
                  <Text style={[LOUD, styles.record]}>NEW BEST</Text>
                </Slant>
              ) : (
                <Text style={[styles.small, EVEN]}>{`Best ${points(outcome.before)}`}</Text>
              )}
            </View>
          </View>
          {tally.best ? (
            <View style={styles.trick} accessible accessibilityLabel={`Best trick: ${tally.best.core}, ${points(tally.bestPoints)} points`} testID="best-trick">
              <View style={styles.trickText}>
                <Text style={styles.small}>Best trick</Text>
                <Text style={[LOUD, styles.trickName]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {tally.best.core}
                </Text>
              </View>
              <Text style={[LOUD, EVEN, styles.trickPoints]}>{`+${points(tally.bestPoints)}`}</Text>
            </View>
          ) : null}
          <View style={styles.facts}>
            <Fact name="Park" value={`${tally.stages}/${STAGES.length}`} />
            <Fact name="Longest air" value={`${tally.air.toFixed(1)} s`} />
            <Fact name="Top speed" value={`${Math.round(tally.fastest * 3.6)} km/h`} />
          </View>
          <View style={styles.goals}>
            {outcome.goals.map((goal, i) => (
              <Goal key={goal.text} goal={goal} wait={COUNT_TIME + outcome.goals.slice(0, i).filter(({ fresh }) => fresh).length * 330} onStar={onStar} />
            ))}
          </View>
        </View>
        <View style={styles.buttons}>
          <RoundButton icon="menu" label="All rides" testID="rides" size={56} onPress={onRides} />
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
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headText: { flexShrink: 1 },
  headSide: { alignItems: 'flex-end', gap: 6 },
  rideName: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  ride: { flexShrink: 1, color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  score: { fontSize: 52, lineHeight: 60, letterSpacing: -1 },
  scoreNarrow: { fontSize: 42, lineHeight: 50 },
  record: { fontSize: 17, lineHeight: 22, color: COLORS.ink },
  small: { color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  trick: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
  trickText: { flexShrink: 1 },
  trickName: { fontSize: 19, lineHeight: 25 },
  trickPoints: { fontSize: 19, lineHeight: 25, color: COLORS.hot },
  facts: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.line },
  goals: { gap: 8 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  goalText: { flexShrink: 1, color: COLORS.quiet, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  goalDone: { color: COLORS.white },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
