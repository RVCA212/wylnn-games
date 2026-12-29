/** The daily battle on the title screen, and its leaderboards, which are on the result screen too. */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { online, onResume, usePersistentState, type LeaderboardEntry, type LeaderboardTop } from '@wylnn/sdk';
import { dailyBattle, dayName, today, type DailyMatch } from '../daily';
import { TICK_RATE } from '../sim/defs';
import { AMBER, AMBER_INK, EDGE, INK, MUTED } from './Hud';
import { clock } from './hudModel';

type Board = 'daily' | 'wins';

export interface DailyPanelProps {
  /** Goes up when a win reached the leaderboards, which are then loaded again. */
  refresh: number;
  onStart: (daily: DailyMatch) => void;
  /** The day of a battle that can be continued, or null. */
  savedDay: string | null;
  onContinue: () => void;
}

export function DailyPanel({ refresh, onStart, savedDay, onContinue }: DailyPanelProps) {
  const [start, setStart] = useState<'ready' | 'starting' | 'offline'>('ready');
  /** Whether Wylnn has asked for a player name. The game asks once; after that, the list has a button for it. */
  const [asked, setAsked] = usePersistentState('asked', false);
  // The game can stay open in the background until another day.
  const [now, setNow] = useState(() => today());
  useEffect(() => onResume(() => setNow(today())), []);
  const day = savedDay ?? now;
  const { rivals } = dailyBattle(day);

  // The answer can come after the player went on to something else.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const play = async () => {
    if (start === 'starting') return;
    if (start === 'offline') return onStart({ day: now, run: null });
    setStart('starting');
    try {
      if (!asked) {
        await online.leaderboards.join();
        setAsked(true);
      }
      const run = await online.leaderboards.start();
      if (here.current) onStart({ day: now, run: run?.id ?? null });
    } catch (error) {
      console.warn(error);
      if (here.current) setStart('offline');
    }
  };

  return (
    <>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.day}>{dayName(day)}</Text>
          <Text style={styles.note}>
            {rivals.length} {rivals.length === 1 ? 'opponent' : 'opponents'}, {rivals[0]}
          </Text>
        </View>
        <Pressable
          testID="daily-start"
          accessibilityRole="button"
          onPress={savedDay === null ? () => void play() : onContinue}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonLabel}>{savedDay !== null ? 'Continue' : start === 'starting' ? 'Starting' : start === 'offline' ? 'Play anyway' : 'Play'}</Text>
        </Pressable>
      </View>
      {savedDay !== null && savedDay !== now ? (
        <View style={styles.message}>
          <Small testID="daily-new" label={start === 'offline' ? "Play today's battle anyway" : "Play today's battle"} onPress={() => void play()} />
        </View>
      ) : null}
      <Text style={start === 'offline' ? styles.warning : styles.note}>
        {start === 'offline'
          ? 'No connection. You can play, but your win will not be on the list.'
          : 'Everyone gets the same map. The fastest win is first. You can try again as often as you like.'}
      </Text>
      <DailyLists day={day} refresh={refresh} />
    </>
  );
}

/** The ten fastest wins of a day, and the ten players with the most daily wins this month. */
export function DailyLists({ day, refresh }: { day: string; refresh: number }) {
  const [board, setBoard] = useState<Board>('daily');
  const [list, setList] = useState<(LeaderboardTop & { board: Board; named: boolean }) | 'loading' | 'failed'>('loading');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setList('loading');
    Promise.all([online.leaderboards.top(board, board === 'daily' ? { day } : {}), online.leaderboards.player()]).then(
      ([top, player]) => {
        if (!cancelled) setList({ ...top, board, named: player !== null });
      },
      (error: unknown) => {
        console.warn(error);
        if (!cancelled) setList('failed');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [board, day, refresh, tries]);

  const again = () => setTries((count) => count + 1);
  const choose = () => {
    online.leaderboards.join().then((player) => {
      if (player) again();
    }, console.warn);
  };

  return (
    <>
      <View style={styles.boards} accessibilityRole="tablist">
        <Tab testID="board-daily" label="Fastest wins" on={board === 'daily'} onPress={() => setBoard('daily')} />
        <Tab testID="board-wins" label="Most wins this month" on={board === 'wins'} onPress={() => setBoard('wins')} />
      </View>
      <ScrollView style={styles.list} testID="daily-list">
        {list === 'loading' ? <Text style={styles.note}>Loading</Text> : null}
        {list === 'failed' ? (
          <View style={styles.message}>
            <Text style={styles.note}>The list could not be loaded. Check your connection.</Text>
            <Small label="Try again" onPress={again} />
          </View>
        ) : null}
        {typeof list === 'object' ? (
          <>
            {list.entries.length === 0 ? <Text style={styles.note}>No wins yet. Be the first.</Text> : null}
            {list.entries.map((entry) => (
              <Row key={entry.rank} entry={entry} board={list.board} />
            ))}
            {list.you && !list.entries.some((entry) => entry.you) ? <Row entry={list.you} board={list.board} /> : null}
            {list.named ? null : (
              <View style={styles.message}>
                <Text style={styles.note}>Choose a player name before a battle to be on this list.</Text>
                <Small testID="daily-name" label="Choose a name" onPress={choose} />
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

function Row({ entry, board }: { entry: LeaderboardEntry; board: Board }) {
  const mine = entry.you && styles.mine;
  const lost = board === 'daily' ? `${entry.result.lost} lost` : '';
  const value = board === 'daily' ? clock(Number(entry.result.seconds) * TICK_RATE) : `${entry.total} ${entry.total === 1 ? 'win' : 'wins'}`;
  return (
    <View style={styles.row} accessible accessibilityLabel={[`${entry.rank}. ${entry.name}`, entry.you && 'you', value, lost].filter(Boolean).join(', ')}>
      <Text style={[styles.rank, mine]}>{entry.rank}</Text>
      <Text style={[styles.name, mine]} numberOfLines={1}>
        {entry.name}
      </Text>
      <Text style={styles.note}>{lost}</Text>
      <Text style={[styles.value, mine]}>{value}</Text>
    </View>
  );
}

export function Tab({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={{ top: 8, bottom: 8 }} onPress={onPress} style={[styles.tab, on && styles.tabOn]}>
      <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{label}</Text>
    </Pressable>
  );
}

export function Small({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.button, styles.buttonQuiet, pressed && styles.pressed]}>
      <Text style={[styles.buttonLabel, styles.buttonLabelQuiet]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.7,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headText: {
    flex: 1,
  },
  day: {
    color: INK,
    fontSize: 16,
    fontWeight: '800',
  },
  note: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 17,
  },
  warning: {
    color: AMBER,
    fontSize: 13,
    lineHeight: 17,
  },
  button: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AMBER,
    backgroundColor: AMBER,
  },
  buttonQuiet: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    backgroundColor: 'transparent',
    borderColor: INK,
  },
  buttonLabel: {
    color: AMBER_INK,
    fontSize: 15,
    fontWeight: '800',
  },
  buttonLabelQuiet: {
    color: INK,
    fontSize: 13,
  },
  boards: {
    flexDirection: 'row',
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: EDGE,
  },
  tab: {
    paddingVertical: 5,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabOn: {
    borderBottomColor: AMBER,
  },
  tabLabel: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '800',
  },
  tabLabelOn: {
    color: AMBER,
  },
  list: {
    flex: 1,
  },
  message: {
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 26,
    gap: 8,
  },
  rank: {
    minWidth: 22,
    color: MUTED,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  name: {
    flex: 1,
    color: INK,
    fontSize: 14,
    fontWeight: '700',
  },
  value: {
    minWidth: 48,
    color: INK,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  mine: {
    color: AMBER,
  },
});
