/**
 * The two screens around a match: the title screen, where the player picks a
 * level and how many opponents to have, and the result screen at the end.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePersistentState, type Insets } from '@wylnn/sdk';
import { dayName } from '../daily';
import type { AiLevel } from '../sim/ai';
import { TICK_RATE } from '../sim/defs';
import type { PlayerStats } from '../sim/world';
import { DailyLists, DailyPanel, Small, Tab, type DailyPanelProps } from './Daily';
import { AMBER, AMBER_INK, EDGE, INK, MUTED, PANEL } from './Hud';

const LEVELS: ReadonlyArray<{ level: AiLevel; label: string; blurb: string }> = [
  { level: 'easy', label: 'Easy', blurb: 'Slow to build and attack. Good for a first match.' },
  { level: 'normal', label: 'Normal', blurb: 'Builds and attacks at a fair pace.' },
  { level: 'hard', label: 'Hard', blurb: 'Fast, with a large army.' },
];

export type Opponents = 1 | 2 | 3;

/** The map grows with the number of clans (see `mapSizeFor`). */
const OPPONENTS: ReadonlyArray<{ count: Opponents; note: string }> = [
  { count: 1, note: 'opponent, small map' },
  { count: 2, note: 'opponents, medium map' },
  { count: 3, note: 'opponents, large map' },
];

const HOW_TO_PLAY = [
  'Tap a settler, then tap berries, a tree or ore. The settler brings it in.',
  'With a settler selected, press Build. Huts give room for more people.',
  'Tap the Hold to train settlers and to reach the next era.',
  'Build a Barracks to train fighters. Tap the map to send them.',
  'Press and hold a button to learn more.',
  'To select a group, tap the pencil and draw a circle around them. Use two fingers to zoom.',
  'Destroy the Hold of every rival clan to win.',
];

export interface TitleProps {
  insets: Insets;
  level: AiLevel;
  onLevel: (level: AiLevel) => void;
  opponents: Opponents;
  onOpponents: (opponents: Opponents) => void;
  music: boolean;
  onMusic: (on: boolean) => void;
  sounds: boolean;
  onSounds: (on: boolean) => void;
  onStart: () => void;
  /** Null when there is no match to continue. */
  onContinue: (() => void) | null;
  daily: DailyPanelProps;
}

/** A setting as a line of small text, so that it stays in the background. */
function Switch({ label, on, onChange, testID }: { label: string; on: boolean; onChange: (on: boolean) => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={{ top: 6, bottom: 12 }}
      onPress={() => onChange(!on)}
      style={({ pressed }) => [styles.switch, pressed && styles.pressed]}
    >
      <Text style={styles.levelBlurb}>
        {label}: <Text style={on ? styles.switchOn : null}>{on ? 'On' : 'Off'}</Text>
      </Text>
    </Pressable>
  );
}

export function Title({ insets, level, onLevel, opponents, onOpponents, music, onMusic, sounds, onSounds, onStart, onContinue, daily }: TitleProps) {
  const [side, setSide] = usePersistentState<'help' | 'daily'>('side', 'help');
  const chosen = LEVELS.find((entry) => entry.level === level) ?? LEVELS[1]!;
  return (
    <View
      style={[styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 28, paddingRight: insets.right + 28 }]}
    >
      <View style={styles.column}>
        <Text style={styles.title}>Dawnhold</Text>
        <Text style={styles.tagline}>Gather, build and take the rival hold.</Text>

        <View style={styles.levels} accessibilityRole="radiogroup">
          {LEVELS.map((entry) => (
            <Pressable
              key={entry.level}
              testID={`level-${entry.level}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: entry.level === level }}
              onPress={() => onLevel(entry.level)}
              style={({ pressed }) => [styles.level, entry.level === level && styles.levelChosen, pressed && styles.pressed]}
            >
              <Text style={[styles.levelLabel, entry.level === level && styles.levelLabelChosen]}>{entry.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.levelBlurb}>{chosen.blurb}</Text>

        <View style={styles.opponents}>
          <View style={styles.levels} accessibilityRole="radiogroup">
            {OPPONENTS.map(({ count, note }) => (
              <Pressable
                key={count}
                testID={`opponents-${count}`}
                accessibilityRole="radio"
                accessibilityLabel={`${count} ${note}`}
                accessibilityState={{ selected: count === opponents }}
                onPress={() => onOpponents(count)}
                style={({ pressed }) => [styles.level, styles.count, count === opponents && styles.levelChosen, pressed && styles.pressed]}
              >
                <Text style={[styles.levelLabel, count === opponents && styles.levelLabelChosen]}>{count}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.levelBlurb, styles.opponentsNote]}>{OPPONENTS.find(({ count }) => count === opponents)?.note}</Text>
        </View>

        <View style={styles.buttons}>
          <Pressable testID="start" accessibilityRole="button" onPress={onStart} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonLabel}>New match</Text>
          </Pressable>
          {onContinue ? (
            <Pressable
              testID="continue"
              accessibilityRole="button"
              onPress={onContinue}
              style={({ pressed }) => [styles.button, styles.buttonQuiet, pressed && styles.pressed]}
            >
              <Text style={[styles.buttonLabel, styles.buttonLabelQuiet]}>Continue</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.switches}>
          <Switch label="Music" on={music} onChange={onMusic} testID="music" />
          <Switch label="Sounds" on={sounds} onChange={onSounds} testID="sounds" />
        </View>
      </View>

      <View style={[styles.help, side === 'daily' && styles.helpTall]}>
        <View style={styles.tabs} accessibilityRole="tablist">
          <Tab testID="side-help" label="How to play" on={side === 'help'} onPress={() => setSide('help')} />
          <Tab testID="side-daily" label="Daily battle" on={side === 'daily'} onPress={() => setSide('daily')} />
        </View>
        {side === 'daily' ? (
          <DailyPanel {...daily} />
        ) : (
          HOW_TO_PLAY.map((line, at) => (
            <View key={at} style={styles.helpRow}>
              <Text style={styles.helpNumber}>{at + 1}</Text>
              <Text style={styles.helpLine}>{line}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

/** What became of a win in the daily battle: `none` when it was not for the leaderboards. */
export type Sent = 'none' | 'sending' | 'failed' | { rank: number | null };

export interface ResultProps {
  insets: Insets;
  won: boolean;
  ticks: number;
  stats: PlayerStats;
  onAgain: () => void;
  /** Null after a match that was not a daily battle. */
  daily: { day: string; sent: Sent; refresh: number; onSend: () => void } | null;
}

function sentText(sent: Sent): string {
  if (sent === 'none') return 'This win is not on the list. It needs a player name and a connection at the start.';
  if (sent === 'sending') return 'Sending your win';
  if (sent === 'failed') return 'Your win was not sent. The game keeps it and tries again later.';
  return sent.rank === null ? 'Your win was sent.' : `You are number ${sent.rank} in this daily battle.`;
}

export function Result({ insets, won, ticks, stats, onAgain, daily }: ResultProps) {
  const seconds = Math.floor(ticks / TICK_RATE);
  const figures: Array<[string, string]> = [
    ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`],
    ['Gathered', String(Math.floor(stats.gathered))],
    ['Trained', String(stats.trained)],
    ['Built', String(stats.built)],
    ['Defeated', String(stats.kills)],
    ['Lost', String(stats.lost)],
  ];
  const edges = { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 };
  const result = (
    <>
      <Text style={styles.title} testID="result">
        {won ? 'Victory' : 'Defeat'}
      </Text>
      <Text style={styles.tagline}>{won ? 'No rival hold is left standing.' : 'Your hold has fallen.'}</Text>
      {daily && won ? (
        <Text style={styles.sent} testID="daily-sent">
          {sentText(daily.sent)}
        </Text>
      ) : null}
      <View style={[styles.figures, daily && styles.figuresNarrow]}>
        {figures.map(([label, value]) => (
          <View key={label} style={[styles.figure, daily && styles.figureNarrow]}>
            <Text style={styles.figureValue}>{value}</Text>
            <Text style={styles.figureLabel}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={styles.after}>
        <Pressable testID="again" accessibilityRole="button" onPress={onAgain} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonLabel}>Play again</Text>
        </Pressable>
        {daily?.sent === 'failed' ? <Small testID="daily-send" label="Send again" onPress={daily.onSend} /> : null}
      </View>
    </>
  );
  if (!daily) return <View style={[styles.overlay, styles.result, edges]}>{result}</View>;
  return (
    <View style={[styles.overlay, edges, { paddingLeft: insets.left + 28, paddingRight: insets.right + 28 }]}>
      <View style={[styles.column, styles.result]}>{result}</View>
      <View style={[styles.help, styles.helpTall]}>
        <Text style={styles.helpTitle}>{dayName(daily.day)}</Text>
        <DailyLists day={daily.day} refresh={daily.refresh} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.7,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
    backgroundColor: 'rgba(11, 16, 12, 0.72)',
  },
  result: {
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 10,
  },
  column: {
    flex: 1,
    gap: 8,
  },
  title: {
    color: INK,
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1,
  },
  tagline: {
    color: MUTED,
    fontSize: 15,
    lineHeight: 20,
  },
  levels: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    padding: 3,
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  level: {
    minWidth: 76,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderRadius: 999,
  },
  levelChosen: {
    backgroundColor: INK,
  },
  levelLabel: {
    color: INK,
    fontSize: 14,
    fontWeight: '800',
  },
  levelLabelChosen: {
    color: '#10160F',
  },
  levelBlurb: {
    color: MUTED,
    fontSize: 13,
  },
  opponents: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  count: {
    minWidth: 40,
  },
  opponentsNote: {
    flexShrink: 1,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  button: {
    minWidth: 150,
    paddingVertical: 14,
    paddingHorizontal: 26,
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AMBER,
    backgroundColor: AMBER,
  },
  buttonQuiet: {
    backgroundColor: 'transparent',
    borderColor: INK,
  },
  buttonLabel: {
    color: AMBER_INK,
    fontSize: 17,
    fontWeight: '800',
  },
  buttonLabelQuiet: {
    color: INK,
  },
  switches: {
    flexDirection: 'row',
  },
  switch: {
    paddingVertical: 6,
    paddingRight: 20,
  },
  switchOn: {
    color: INK,
    fontWeight: '800',
  },
  sent: {
    color: AMBER,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  after: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tabs: {
    flexDirection: 'row',
    gap: 18,
  },
  help: {
    flex: 1,
    padding: 14,
    gap: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  // As high as the screen allows: the list in it scrolls.
  helpTall: {
    alignSelf: 'stretch',
  },
  helpTitle: {
    color: AMBER,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  helpRow: {
    flexDirection: 'row',
    gap: 8,
  },
  helpNumber: {
    width: 14,
    color: MUTED,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  helpLine: {
    flex: 1,
    color: INK,
    fontSize: 13,
    lineHeight: 17,
  },
  figures: {
    flexDirection: 'row',
    gap: 22,
    marginVertical: 12,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: EDGE,
    backgroundColor: PANEL,
  },
  figure: {
    alignItems: 'center',
    gap: 2,
  },
  // Two rows of three, beside the lists of the daily battle.
  figuresNarrow: {
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 0,
    rowGap: 8,
    marginVertical: 4,
    paddingHorizontal: 6,
  },
  figureNarrow: {
    width: '33%',
  },
  figureValue: {
    color: INK,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  figureLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});
