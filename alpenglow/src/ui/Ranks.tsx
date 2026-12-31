/** The ten best riders of a run, and the player's own place when it is further down. */
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { online, type Insets, type LeaderboardEntry, type LeaderboardTop } from '@wylnn/sdk';
import { RUNS, type RunPlan } from '../world/runs';
import { BigButton, RoundButton } from './parts';
import { Panel } from './Panel';
import { RunSign } from './Title';
import { COLORS, EVEN, LOUD, points } from './theme';

type List = LeaderboardTop & { named: boolean };

export function Ranks({ insets, height, first, onClose }: { insets: Insets; height: number; first: RunPlan; onClose: () => void }) {
  const [run, setRun] = useState(first);
  const [list, setList] = useState<List | 'loading' | 'failed'>('loading');
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    // The answer for a run that is no longer on show is thrown away.
    let late = false;
    setList('loading');
    Promise.all([online.leaderboards.top('best', { run: run.id }), online.leaderboards.player()]).then(
      ([top, player]) => {
        if (!late) setList({ ...top, named: player !== null });
      },
      (error: unknown) => {
        console.warn(error);
        if (!late) setList('failed');
      },
    );
    return () => {
      late = true;
    };
  }, [run, asked]);

  const reload = useCallback(() => setAsked((current) => current + 1), []);
  const choose = useCallback(() => {
    online.leaderboards.join().then((player) => {
      if (player) reload();
    }, console.warn);
  }, [reload]);
  const place = RUNS.indexOf(run);
  const { entries, you, named } = typeof list === 'string' ? { entries: [], you: null, named: true } : list;
  return (
    <Panel title="Best riders" insets={insets} onClose={onClose} testID="ranks-panel" style={{ height: Math.min(height - insets.top - 64, 660) }}>
      <View style={styles.runs}>
        <RoundButton icon="left" label="Run before" size={42} style={styles.arrow} disabled={place === 0} onPress={() => setRun(RUNS[place - 1]!)} />
        <View style={styles.run}>
          <RunSign run={run} size={24} />
          <Text style={[LOUD, styles.runName]} numberOfLines={1}>
            {run.name}
          </Text>
        </View>
        <RoundButton icon="right" label="Next run" size={42} style={styles.arrow} disabled={place === RUNS.length - 1} onPress={() => setRun(RUNS[place + 1]!)} />
      </View>
      <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
        {list === 'loading' ? <Text style={styles.text}>Loading</Text> : null}
        {list === 'failed' ? (
          <>
            <Text style={styles.text}>The list could not be loaded. Check your connection.</Text>
            <BigButton label="TRY AGAIN" loud={false} size={19} style={styles.button} onPress={reload} />
          </>
        ) : null}
        {typeof list === 'object' && entries.length === 0 ? <Text style={styles.text}>No scores yet. Be the first.</Text> : null}
        {entries.map((entry) => (
          <Row key={entry.rank} entry={entry} />
        ))}
        {you && !entries.some((entry) => entry.you) ? (
          <View style={styles.own}>
            <Row entry={you} />
          </View>
        ) : null}
        {named ? null : (
          <>
            <Text style={styles.text}>Choose a player name to be on this list.</Text>
            <BigButton label="CHOOSE A NAME" loud={false} size={19} style={styles.button} onPress={choose} />
          </>
        )}
      </ScrollView>
    </Panel>
  );
}

export function Row({ entry, style }: { entry: LeaderboardEntry; style?: StyleProp<ViewStyle> }) {
  const mine = entry.you && styles.mine;
  const score = Number(entry.result.score);
  return (
    <View style={[styles.row, style]} accessible accessibilityLabel={`${entry.rank}. ${entry.name}${entry.you ? ', you' : ''}, ${score}`}>
      <Text style={[LOUD, EVEN, styles.rank, mine]}>{entry.rank}</Text>
      <Text style={[styles.name, mine]} numberOfLines={1}>
        {entry.name}
      </Text>
      <Text style={[LOUD, EVEN, styles.points, mine]}>{points(score)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  runs: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { backgroundColor: COLORS.navySoft, borderWidth: 0 },
  run: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  runName: { flexShrink: 1, fontSize: 21, lineHeight: 27 },
  list: { flex: 1 },
  rows: { gap: 2, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 42, gap: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255, 255, 255, 0.08)' },
  rank: { width: 46, color: COLORS.quiet, fontSize: 18, lineHeight: 23 },
  name: { flex: 1, color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  points: { fontSize: 19, lineHeight: 24 },
  mine: { color: COLORS.yellow },
  own: { marginTop: 10 },
  text: { marginVertical: 14, color: COLORS.white, fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
  button: { flexGrow: 0, flexBasis: 'auto', alignSelf: 'stretch' },
});
