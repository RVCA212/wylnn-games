/** The fastest players, with the player's own place when it is further down, and the player's own fastest rides. Over the panel is the mountain. */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { online, type Insets, type LeaderboardEntry, type LeaderboardTop } from '@wylnn/sdk';
import { MEDALS, medalOf, type Ride } from '../sim/profile';
import { timeText } from '../sim/words';
import { RUN } from '../world/runs';
import { BigButton, Medal, NARROW, Word } from './parts';
import { Sheet } from './Sheet';
import { COLORS } from './theme';

type List = LeaderboardTop & { named: boolean };

interface Line {
  rank: number;
  name: string;
  millis: number;
  you: boolean;
}

const lineOf = ({ rank, name, you, result }: LeaderboardEntry): Line => ({ rank, name, you, millis: Number(result.millis) });

const TABS = ['Everyone', 'Your runs'] as const;

interface RanksProps {
  insets: Insets;
  width: number;
  height: number;
  runs: readonly Ride[];
  onClose: () => void;
  onCover: (high: number) => void;
}

export function Ranks({ insets, width, height, runs, onClose, onCover }: RanksProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Everyone');
  const [list, setList] = useState<List | 'loading' | 'failed'>('loading');
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    // An answer that comes when nobody waits for it any more is thrown away.
    let late = false;
    setList('loading');
    Promise.all([online.leaderboards.top('fastest', { slope: RUN.id }), online.leaderboards.player()]).then(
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
    <Sheet insets={insets} width={width} title="Leaderboard" onClose={onClose} onCover={onCover} testID="ranks-panel">
      <View style={styles.tabs}>
        {TABS.map((label) => (
          <Pressable key={label} testID={`tab-${label}`} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === label }} onPress={() => setTab(label)} style={[styles.tab, tab === label && styles.chosen]}>
            <Word text={label} size={11.5} color={tab === label ? COLORS.ink : COLORS.quiet} />
          </Pressable>
        ))}
      </View>
      <ScrollView key={tab} style={{ height: Math.min(height * 0.5 - 90, 430) }} contentContainerStyle={styles.rows}>
        {tab === 'Everyone' ? <Everyone list={list} onReload={reload} onChoose={choose} /> : null}
        {tab === 'Your runs' ? <Lines lines={runs.map(({ route, millis }, i) => ({ rank: i + 1, name: route, millis, you: false }))} /> : null}
        {tab === 'Your runs' && runs.length === 0 ? <Text style={styles.text}>No times yet. Drop in.</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

function Everyone({ list, onReload, onChoose }: { list: List | 'loading' | 'failed'; onReload: () => void; onChoose: () => void }) {
  if (list === 'loading') return <Text style={styles.text}>Loading</Text>;
  if (list === 'failed') {
    return (
      <>
        <Text style={styles.text}>The list could not be loaded. Check your connection.</Text>
        <BigButton label="Try again" size={13} height={44} onPress={onReload} />
      </>
    );
  }
  const { entries, you, named } = list;
  return (
    <>
      {entries.length === 0 ? <Text style={styles.text}>No times yet. Be the first.</Text> : null}
      <Lines lines={entries.map(lineOf)} />
      {you && !entries.some((entry) => entry.you) ? (
        <View style={styles.own}>
          <Row {...lineOf(you)} first={entries[0] ? lineOf(entries[0]).millis : 0} />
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

function Lines({ lines }: { lines: readonly Line[] }) {
  const medals = lines.map(({ millis }) => medalOf(RUN, millis));
  return lines.map((line, i) => (
    <View key={line.rank}>
      {medals[i] !== medals[i - 1] && medals[i]! > 0 ? <Group medal={medals[i]!} /> : null}
      <Row {...line} first={lines[0]!.millis} />
    </View>
  ));
}

/** Over the first time that is good enough for a medal. */
function Group({ medal }: { medal: number }) {
  return (
    <View style={styles.group}>
      <Medal medal={medal} size={26} />
      <Word text={MEDALS[medal - 1]!} size={10.5} color={COLORS.ink} />
      <Word text={`under ${(RUN.medals[medal - 1]! / 1000).toFixed(1)}`} size={9.5} color={COLORS.quiet} />
    </View>
  );
}

function Row({ rank, name, millis, you, first }: Line & { first: number }) {
  const time = timeText(millis);
  const [color, quiet] = you ? [COLORS.white, COLORS.white] : [COLORS.ink, COLORS.quiet];
  return (
    <View style={[styles.row, you && styles.mine]} accessible accessibilityLabel={`${rank}. ${name}${you ? ', you' : ''}, ${time}`}>
      <View style={styles.rank}>
        <Word text={String(rank)} size={10.5} color={quiet} />
      </View>
      <Text style={[styles.name, { color }]} numberOfLines={1}>
        {name}
      </Text>
      <Word text={time} size={12.5} color={color} even />
      <View style={styles.gap}>{millis > first ? <Word text={`+${((millis - first) / 1000).toFixed(3)}`} size={9.5} color={quiet} even /> : null}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 22, marginBottom: -6 },
  tab: { height: 40, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  chosen: { borderBottomColor: COLORS.orange },
  rows: { paddingBottom: 12 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingLeft: 6 },
  row: { flexDirection: 'row', alignItems: 'center', height: 37, paddingHorizontal: 8, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  rank: { width: 26, alignItems: 'flex-end' },
  name: { ...NARROW, flex: 1, fontSize: 19, lineHeight: 24 },
  gap: { width: 52, alignItems: 'flex-end' },
  mine: { backgroundColor: COLORS.ink, borderBottomWidth: 0 },
  own: { marginTop: 10 },
  text: { ...NARROW, marginVertical: 14, color: COLORS.ink, fontSize: 18, lineHeight: 24 },
});
