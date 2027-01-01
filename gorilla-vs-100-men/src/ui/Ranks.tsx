/** The best fights of all players, with the player's own place when it is further down. */
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { online, type Insets, type LeaderboardEntry, type LeaderboardTop } from '@wylnn/sdk';
import { MEN } from '../sim/crowd';
import { timeText } from '../sim/profile';
import { Panel } from './Panel';
import { BigButton, NARROW, Word } from './parts';
import { COLORS } from './theme';

type List = LeaderboardTop & { named: boolean };

interface RanksProps {
  insets: Insets;
  width: number;
  height: number;
  onClose: () => void;
}

export function Ranks({ insets, width, height, onClose }: RanksProps) {
  const [list, setList] = useState<List | 'loading' | 'failed'>('loading');
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    // An answer that comes when nobody waits for it any more is thrown away.
    let late = false;
    setList('loading');
    Promise.all([online.leaderboards.top('toughest'), online.leaderboards.player()]).then(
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
  }, [asked]);
  const reload = useCallback(() => setAsked((current) => current + 1), []);
  const choose = useCallback(() => {
    online.leaderboards.join().then((player) => {
      if (player) reload();
    }, console.warn);
  }, [reload]);
  return (
    <Panel insets={insets} width={width} height={height} wide={520} title="Leaderboard" onClose={onClose} testID="ranks-panel">
      <ScrollView style={{ height: height - insets.top - insets.bottom - 124 }} contentContainerStyle={styles.rows}>
        {list === 'loading' ? <Text style={styles.text}>Loading</Text> : null}
        {list === 'failed' ? (
          <>
            <Text style={styles.text}>The list could not be loaded. Check your connection.</Text>
            <BigButton label="Try again" size={13} height={44} onPress={reload} />
          </>
        ) : null}
        {typeof list === 'object' ? <Everyone list={list} onChoose={choose} /> : null}
      </ScrollView>
    </Panel>
  );
}

function Everyone({ list: { entries, you, named }, onChoose }: { list: List; onChoose: () => void }) {
  return (
    <>
      {entries.length === 0 ? <Text style={styles.text}>No fights yet. Be the first.</Text> : null}
      {entries.map((entry) => (
        <Row key={entry.rank} {...entry} />
      ))}
      {you && !entries.some((entry) => entry.you) ? (
        <View style={styles.own}>
          <Row {...you} />
        </View>
      ) : null}
      {named ? null : (
        <>
          <Text style={styles.text}>Choose a player name to be on this list.</Text>
          <BigButton label="Choose a name" size={13} height={44} onPress={onChoose} />
        </>
      )}
    </>
  );
}

function Row({ rank, name, you, result }: LeaderboardEntry) {
  const men = Number(result.men);
  const time = timeText(Number(result.millis));
  const color = you ? COLORS.amber : COLORS.cream;
  return (
    <View style={[styles.row, you && styles.mine]} accessible accessibilityLabel={`${rank}. ${name}${you ? ', you' : ''}, ${men} men in ${time}`}>
      <View style={styles.rank}>
        <Word text={String(rank)} size={11} color={COLORS.quiet} />
      </View>
      <Text style={[styles.name, { color }]} numberOfLines={1}>
        {name}
      </Text>
      <Word text={men >= MEN ? 'All 100' : `${men} men`} size={12.5} color={color} />
      <View style={styles.time}>
        <Word text={time} size={11.5} color={men >= MEN ? color : COLORS.quiet} even />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', height: 38, paddingHorizontal: 8, gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  rank: { width: 28, alignItems: 'flex-end' },
  name: { ...NARROW, flex: 1, fontSize: 18, lineHeight: 24 },
  time: { width: 62, alignItems: 'flex-end' },
  mine: { backgroundColor: COLORS.soft },
  own: { marginTop: 10 },
  text: { ...NARROW, marginVertical: 14, color: COLORS.cream, fontSize: 17, lineHeight: 24 },
});
