/** The end of a ride: the time, what it was good for, and what comes next. Over it is the mountain with the line that was ridden. */
import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { FIELD, around } from '../sim/field';
import { MEDALS, type Outcome } from '../sim/profile';
import type { Tally } from '../sim/session';
import { placeText, speedOf, timeText } from '../sim/words';
import { RUN, type RunPlan } from '../world/runs';
import { BigButton, Medal, NARROW, Word } from './parts';
import { Sheet, roomOf } from './Sheet';
import { COLORS } from './theme';

export interface ResultProps {
  insets: Insets;
  width: number;
  height: number;
  outcome: Outcome;
  tally: Tally;
  metric: boolean;
  /** The place on the list of all players, once it is known. */
  place: number | null;
  /** The panel was here before: nothing counts up again. */
  again: boolean;
  onAgain: () => void;
  onReplay: () => void;
  onRanks: () => void;
  onHome: () => void;
  /** The medal lands on the panel. */
  onMedal: () => void;
  onCover: (high: number) => void;
}

const COUNT_TIME = 800;

/** The number runs up to what was reached. */
function useCount(goal: number, still: boolean): number {
  const [shown, setShown] = useState(still ? goal : 0);
  useEffect(() => {
    if (still) return undefined;
    const from = Date.now();
    let frame = 0;
    const next = (): void => {
      const t = Math.min(1, (Date.now() - from) / COUNT_TIME);
      setShown(t < 1 ? Math.round(goal * (1 - (1 - t) ** 3)) : goal);
      if (t < 1) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [goal, still]);
  return shown;
}

/** The four medals on a line, slow at the left and fast at the right, with a dot where this ride was. */
function Track({ run, outcome, width }: { run: RunPlan; outcome: Outcome; width: number }) {
  const [bronze, , , crystal] = run.medals;
  const [slow, fast] = [bronze + (bronze - crystal) * 0.28, crystal - (bronze - crystal) * 0.12];
  const at = (millis: number): number => Math.min(1, Math.max(0, (slow - millis) / (slow - fast))) * width;
  const best = outcome.record ? outcome.before : Math.min(outcome.before ?? outcome.millis, outcome.millis);
  return (
    <View style={{ height: 42, width }} accessible accessibilityLabel={run.medals.map((limit, i) => `${MEDALS[i]} ${timeText(limit)}`).join(', ')}>
      <View style={styles.track} />
      <View style={[styles.track, { right: undefined, width: at(outcome.millis), backgroundColor: COLORS.orange }]} />
      {run.medals.map((limit, i) => (
        <View key={MEDALS[i]} style={[styles.onTrack, { left: at(limit) - 20 }]}>
          <Medal medal={i + 1} size={30} won={Math.min(outcome.millis, outcome.before ?? Infinity) <= limit} />
          <Word text={(limit / 1000).toFixed(1)} size={8} color={COLORS.quiet} />
        </View>
      ))}
      {best !== null && best !== outcome.millis ? <View style={[styles.dot, styles.oldDot, { left: at(best) - 5 }]} /> : null}
      <View style={[styles.dot, styles.nowDot, { left: at(outcome.millis) - 8 }]} />
    </View>
  );
}

/** The player and the two of the start list next to them. */
function Rows({ run, millis }: { run: RunPlan; millis: number }) {
  return (
    <View>
      {around(run, millis).map((row) => {
        const color = row.you ? COLORS.white : COLORS.ink;
        const gap = (row.millis - millis) / 1000;
        return (
          <View key={row.rank} style={[styles.row, row.you && styles.own]} accessible accessibilityLabel={`${placeText(row.rank)}, ${row.name}, ${timeText(row.millis)}`}>
            <View style={styles.rank}>
              <Word text={String(row.rank)} size={10} color={row.you ? COLORS.white : COLORS.quiet} />
            </View>
            <Text style={[styles.name, { color }]} numberOfLines={1}>
              {row.name}
            </Text>
            <Word text={timeText(row.millis)} size={12} color={color} even />
            <View style={styles.gap}>{row.you ? null : <Word text={`${gap < 0 ? '-' : '+'}${Math.abs(gap).toFixed(3)}`} size={9.5} color={COLORS.quiet} even />}</View>
          </View>
        );
      })}
    </View>
  );
}

export function Result({ insets, width, height, outcome, tally, metric, place, again, onAgain, onReplay, onRanks, onHome, onMedal, onCover }: ResultProps) {
  const { millis, before, record, medal, rank, rankBefore, route } = outcome;
  const time = useCount(millis, again);
  const [pop] = useState(() => new Animated.Value(again ? 1 : 0));
  useEffect(() => {
    if (again || medal === 0) return undefined;
    const timer = setTimeout(() => {
      pop.setValue(2.4);
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }).start();
      onMedal();
    }, COUNT_TIME);
    return () => clearTimeout(timer);
  }, [again, medal, onMedal, pop]);

  const best = Math.min(millis, before ?? Infinity);
  const next = RUN.medals.findIndex((limit) => best > limit);
  const up = rankBefore === null ? 0 : rankBefore - rank;
  const room = roomOf(width, insets);
  const small = height < 720;
  const news = record ? (before === null ? 'First time down' : `New best, by ${((before - millis) / 1000).toFixed(3)}`) : millis === before ? 'As fast as your best' : `${((millis - before!) / 1000).toFixed(3)} behind your best`;
  const facts = [`${speedOf(tally.top, metric)} ${metric ? 'km/h' : 'mph'} top speed`, `${tally.good}/${tally.jumps} in the ring`];
  if (tally.close) facts.push(`${tally.close} close ${tally.close === 1 ? 'call' : 'calls'}`);
  return (
    <Sheet insets={insets} width={width} onCover={onCover} testID="result" style={{ gap: small ? 9 : 12 }}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Word text={timeText(time)} size={small ? 30 : 34} face="heavy" fit={room - 90} color={COLORS.ink} even testID="result-time" />
          <Word text={news} size={11.5} fit={room - 90} color={record ? COLORS.orange : COLORS.quiet} testID="result-news" />
        </View>
        {medal > 0 ? (
          <Animated.View style={{ transform: [{ scale: pop }] }}>
            <Medal medal={medal} size={66} />
          </Animated.View>
        ) : null}
      </View>
      <Text style={styles.text} testID="result-route">{`${route}. ${facts.join(', ')}.`}</Text>
      <Track run={RUN} outcome={outcome} width={room} />
      <View style={styles.line}>
        <Word text={`${placeText(rank)} of ${FIELD} in the club${up > 0 ? `, up ${up}` : ''}`} size={10} color={COLORS.ink} />
        <Word text={next >= 0 ? `${((best - RUN.medals[next]!) / 1000).toFixed(3)} to ${MEDALS[next]}` : place ? `No. ${place} of all players` : ''} size={10} color={COLORS.ink} />
      </View>
      {small ? null : <Rows run={RUN} millis={best} />}
      <View style={styles.buttons}>
        <BigButton label="Again" testID="again" size={18} style={styles.wide} onPress={onAgain} />
        <BigButton label="Replay" testID="replay" loud={false} size={12.5} style={styles.narrow} onPress={onReplay} />
      </View>
      <View style={styles.buttons}>
        <BigButton label="Leaderboard" testID="ranks" loud={false} size={12.5} height={42} style={styles.wide} onPress={onRanks} />
        <BigButton label="Home" testID="home" loud={false} size={12.5} height={42} style={styles.narrow} onPress={onHome} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headText: { gap: 11 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  text: { ...NARROW, color: COLORS.quiet, fontSize: 16, lineHeight: 20 },
  track: { position: 'absolute', left: 0, right: 0, top: 13, height: 4, backgroundColor: 'rgba(26, 26, 46, 0.16)' },
  onTrack: { position: 'absolute', top: -2, width: 40, alignItems: 'center', gap: 3 },
  dot: { position: 'absolute' },
  nowDot: { top: 7, width: 16, height: 16, borderRadius: 8, borderWidth: 2.5, borderColor: COLORS.white, backgroundColor: COLORS.orange },
  oldDot: { top: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.ink },
  row: { flexDirection: 'row', alignItems: 'center', height: 32, paddingHorizontal: 8, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  own: { backgroundColor: COLORS.ink, borderBottomWidth: 0 },
  rank: { width: 22, alignItems: 'flex-end' },
  name: { ...NARROW, flex: 1, fontSize: 18, lineHeight: 23 },
  gap: { width: 52, alignItems: 'flex-end' },
  buttons: { flexDirection: 'row', gap: 10 },
  wide: { flex: 1.5 },
  narrow: { flex: 1 },
});
