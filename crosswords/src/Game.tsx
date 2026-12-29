import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { haptics, useGamePaused, usePersistentState, useSafeAreaInsets } from '@wylnn/sdk';
import { Board } from './Board';
import { Celebration } from './Celebration';
import {
  advance,
  buildSchedule,
  erase,
  formatLocalDateKey,
  formatTime,
  isFilledRight,
  isSolved,
  nextUnsolved,
  openPuzzle,
  reveal,
  selectTile,
  step,
  streak,
  wordEntry,
  wrongCells,
} from './crossword';
import type { Letters, ScheduledDay, Selection } from './crossword';
import { dailyPuzzleSpecs } from './puzzles';
import type { WordOfTheDay } from './puzzles';
import { useSavedState } from './saved';
import { themes, vibes } from './theme';
import type { ThemeColors, ThemeMode } from './theme';

const empty: Letters = {};
const none: number[] = [];
/** The chosen day only counts on the date it was chosen on, so the game opens on the newest puzzle each day. */
type Save = { selected?: { date: string; on: string }; boards: Record<string, Letters> };
type Settings = { theme: ThemeMode; autoCheck: boolean; knowsDirection?: boolean; hideTimer?: boolean; hideHints?: boolean };
/**
 * Seconds spent on each day's puzzle, the squares that hints filled in, and the dates on which the player solved one.
 * A puzzle that was started before the game kept time has no seconds.
 */
type Stats = { times: Record<string, number>; revealed: Record<string, number[]>; solvedOn: string[] };
type Message = { text: string; error?: boolean };
type Overlay = 'word' | 'restart' | 'settings' | 'hint' | null;

const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });
const sans = Platform.select({ ios: 'System', android: 'sans-serif', default: 'sans-serif' });

const MAX_WIDTH = 500;
const DAY_GAP = 3;
const STRIP_PADDING = 4;
const activate = Platform.OS === 'android' ? [{ name: 'activate' }] : undefined;

export function Game() {
  const insets = useSafeAreaInsets();
  const paused = useGamePaused();
  const { height, width } = useWindowDimensions();
  const [todayKey, setTodayKey] = useState(() => formatLocalDateKey(new Date()));
  const [save, setSave, loaded] = useSavedState<Save>('crossword-daily-v1', { boards: {} });
  const [settings, setSettings, settingsLoaded] = usePersistentState<Settings>('crossword-settings-v1', {
    theme: 'light',
    autoCheck: false,
  });
  const [stats, setStats, statsLoaded] = useSavedState<Stats>('crossword-stats-v1', { times: {}, revealed: {}, solvedOn: [] });
  const [cursor, setCursor] = useState<{ dateKey: string; selection: Selection } | null>(null);
  const [marks, setMarks] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<Message | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [bodyHeight, setBodyHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(64);
  const [celebrationId, setCelebrationId] = useState(0);

  const themeMode: ThemeMode = vibes.find(({ id }) => id === settings.theme)?.id ?? 'light';
  const theme = themes[themeMode];
  const styles = useMemo(() => createStyles(theme), [theme]);

  const schedule = useMemo(() => buildSchedule(dailyPuzzleSpecs, todayKey), [todayKey]);
  const newest = schedule.length - 1;
  const savedIndex = save.selected?.on === todayKey ? schedule.findIndex((item) => item.dateKey === save.selected?.date) : -1;
  const dayIndex = savedIndex >= 0 ? savedIndex : newest;
  const day = schedule[dayIndex]!;
  const puzzle = day.puzzle;
  const letters = save.boards[day.dateKey] ?? empty;
  const selection = cursor?.dateKey === day.dateKey ? cursor.selection : openPuzzle(puzzle, letters);
  const filled = puzzle.tiles.filter((tile, cell) => tile && letters[cell]).length;
  const solved = isSolved(puzzle, letters);
  const ready = loaded && statsLoaded;
  const seconds = stats.times[day.dateKey];
  const revealed = stats.revealed[day.dateKey] ?? none;
  const days = streak(stats.solvedOn, todayKey);
  const theWord = useMemo(() => wordEntry(puzzle), [puzzle]);
  const foundWord = theWord !== undefined && isFilledRight(puzzle, theWord, letters);
  const timing = ready && !paused && !solved && seconds !== undefined && overlay !== 'settings' && overlay !== 'word';
  const clock = seconds === undefined || settings.hideTimer ? null : formatTime(seconds);
  const activeMarks = useMemo(
    () => (settings.autoCheck ? wrongCells(puzzle, letters) : marks),
    [settings.autoCheck, puzzle, letters, marks],
  );
  const complete = schedule.map((item) => isSolved(item.puzzle, save.boards[item.dateKey] ?? empty));
  // One digit per day: a string stays equal between key presses, so the day strip is not drawn again.
  const solvedDays = complete.map(Number).join('');
  const allSolved = complete.every(Boolean);
  const nextDay = nextUnsolved(complete, dayIndex);
  const dateCaps = `${day.dayShort}, ${day.dateLabel}`.toUpperCase();

  const compact = height - insets.top - insets.bottom < 700;
  const side = width < 365 ? 12 : 18;
  const contentWidth = Math.min(MAX_WIDTH, width - insets.left - insets.right) - side * 2;
  const gridFull = !solved && filled === puzzle.total;
  const showHint = settingsLoaded && !settings.knowsDirection;
  // What the usual two-line clue, the gaps and the padding take from the height, next to the puzzle header.
  const reserved = headerHeight + (compact ? 80 : 92) + (showHint ? 18 : 0);
  const heightBudget = bodyHeight ? bodyHeight - reserved : contentWidth;
  const cellSize = Math.floor(Math.min((contentWidth - 2) / puzzle.width, Math.max(24, (heightBudget - 2) / puzzle.height), 44));

  const toRevisit = (count: number) => `${count} ${count === 1 ? 'letter' : 'letters'} to revisit.`;
  const message: Message | null = solved ? null : feedback ?? (!gridFull ? null
    : activeMarks.length ? { text: `Grid full! ${toRevisit(activeMarks.length)}`, error: true }
    : { text: 'Grid full! Tap ✓ to check your letters.' });

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!timing) return;
    const timer = setInterval(() => {
      setStats((previous) => ({ ...previous, times: { ...previous.times, [day.dateKey]: (previous.times[day.dateKey] ?? 0) + 1 } }));
    }, 1000);
    return () => clearInterval(timer);
  }, [timing, day.dateKey, setStats]);

  useEffect(() => {
    if (paused) {
      setOverlay(null);
      return;
    }
    const currentKey = formatLocalDateKey(new Date());
    if (currentKey !== todayKey) setTodayKey(currentKey);
  }, [paused, todayKey]);

  // Two quick key presses can arrive before the screen is drawn again, so typing reads the board from here.
  const live = useRef({ letters, selection });
  live.current = { letters, selection };

  function select(next: Selection) {
    live.current.selection = next;
    setCursor({ dateKey: day.dateKey, selection: next });
  }

  function move(offset: 1 | -1) {
    if (paused || solved || !ready) return;
    select(step(puzzle, selection, letters, offset, activeMarks));
    haptics.selection();
  }

  function pick(cell: number) {
    if (paused || solved || !ready) return;
    const next = selectTile(puzzle, selection, cell);
    if (cell === selection.cell && next.entry !== selection.entry && !settings.knowsDirection) {
      setSettings((previous) => ({ ...previous, knowsDirection: true }));
    }
    select(next);
    haptics.selection();
  }

  const latestPick = useRef(pick);
  latestPick.current = pick;
  const pickCell = useCallback((cell: number) => latestPick.current(cell), []);

  function flipDirection() {
    pick(selection.cell);
  }

  function chooseDay(index: number) {
    if (paused || !ready || index === dayIndex) return;
    const target = schedule[index];
    if (!target) return;
    setCursor(null);
    setMarks([]);
    setFeedback(null);
    setOverlay(null);
    setCelebrationId(0);
    setSave((previous) => ({ ...previous, selected: { date: target.dateKey, on: todayKey } }));
    haptics.selection();
  }

  const latestChooseDay = useRef(chooseDay);
  latestChooseDay.current = chooseDay;
  const chooseStripDay = useCallback((index: number) => latestChooseDay.current(index), []);

  function storeBoard(next: Letters, nextSelection: Selection, changed: number[], typedLetter?: string) {
    const wasSolved = solved;
    const nowSolved = isSolved(puzzle, next);
    live.current.letters = next;
    setSave((previous) => ({ ...previous, boards: { ...previous.boards, [day.dateKey]: next } }));
    select(nextSelection);
    setMarks((previous) => previous.filter((cell) => !changed.includes(cell)));
    setFeedback(null);
    // The clock starts with the first letter.
    if (!filled && seconds === undefined) {
      setStats((previous) => ({ ...previous, times: { ...previous.times, [day.dateKey]: 0 } }));
    }
    if (!wasSolved && nowSolved) {
      const now = formatLocalDateKey(new Date());
      setStats((previous) => previous.solvedOn.includes(now) ? previous : { ...previous, solvedOn: [...previous.solvedOn, now] });
      setCelebrationId((id) => id + 1);
    } else if (typedLetter && !foundWord && theWord && isFilledRight(puzzle, theWord, next)) {
      setFeedback({ text: '🥚 Word of the Day found!' });
    }
  }

  // The keyboard does not vibrate.
  function type(letter: string) {
    const { letters, selection } = live.current;
    if (paused || !ready || isSolved(puzzle, letters)) return;
    const next = { ...letters, [selection.cell]: letter };
    storeBoard(next, advance(puzzle, selection, next), [selection.cell], letter);
  }

  function backspace() {
    const { letters, selection } = live.current;
    if (paused || !ready || isSolved(puzzle, letters)) return;
    const next = erase(selection, letters);
    storeBoard(next.letters, next.selection, [next.selection.cell]);
  }

  const latestKeys = useRef({ type, backspace });
  latestKeys.current = { type, backspace };
  const typeKey = useCallback((letter: string) => latestKeys.current.type(letter), []);
  const eraseKey = useCallback(() => latestKeys.current.backspace(), []);

  function hint(wholeWord: boolean) {
    if (paused || solved || !ready) return;
    setOverlay(null);
    const next = reveal(puzzle, selection, letters, wholeWord);
    const last = next.cells.at(-1);
    if (last === undefined) {
      setFeedback({ text: 'That word is already right.' });
      return;
    }
    setStats((previous) => ({
      ...previous,
      revealed: { ...previous.revealed, [day.dateKey]: [...new Set([...(previous.revealed[day.dateKey] ?? []), ...next.cells])] },
    }));
    storeBoard(next.letters, advance(puzzle, { entry: selection.entry, cell: last }, next.letters), next.cells);
    haptics.selection();
  }

  function open(next: Overlay) {
    setOverlay(next);
    haptics.selection();
  }

  function check() {
    if (paused || !ready) return;
    const wrong = wrongCells(puzzle, letters);
    setMarks(wrong);
    setFeedback(!filled ? { text: 'Enter a letter to check it.' } : wrong.length ? { text: toRevisit(wrong.length), error: true } : { text: 'All entered letters look good.' });
    haptics.notify(wrong.length ? 'warning' : 'success');
  }

  function restart() {
    if (paused || !ready) return;
    setSave((previous) => ({ ...previous, boards: { ...previous.boards, [day.dateKey]: {} } }));
    setStats((previous) => {
      const times = { ...previous.times };
      const hints = { ...previous.revealed };
      delete times[day.dateKey];
      delete hints[day.dateKey];
      return { ...previous, times, revealed: hints };
    });
    setCursor(null);
    setMarks([]);
    setFeedback(null);
    setOverlay(null);
    setCelebrationId(0);
  }

  function setThemeMode(mode: ThemeMode) {
    setSettings((previous) => ({ ...previous, theme: mode }));
    haptics.selection();
  }

  function toggleAutoCheck() {
    setSettings((previous) => {
      const nextAutoCheck = !previous.autoCheck;
      if (!nextAutoCheck) setMarks([]);
      return { ...previous, autoCheck: nextAutoCheck };
    });
    setFeedback(null);
    haptics.selection();
  }

  function toggleTimer() {
    setSettings((previous) => ({ ...previous, hideTimer: !previous.hideTimer }));
    haptics.selection();
  }

  function toggleHints() {
    setSettings((previous) => ({ ...previous, hideHints: !previous.hideHints }));
    haptics.selection();
  }

  const results = seconds === undefined && !revealed.length ? null : [
    clock && `⏱ ${clock}`,
    revealed.length ? `${revealed.length} ${revealed.length === 1 ? 'letter' : 'letters'} revealed` : 'No hints',
    days > 1 && `🔥 ${days} days in a row`,
  ].filter(Boolean).join('  ·  ');

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.main} accessibilityElementsHidden={overlay !== null} importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}>
        <View style={[styles.masthead, { paddingHorizontal: side }, compact && styles.mastheadCompact]}>
          <View style={styles.mark} accessible={false}>
            <View style={styles.markRow}><View style={styles.markCream} /><View style={styles.markGold} /></View>
            <View style={styles.markRow}><View style={styles.markEmpty} /><View style={styles.markCream} /></View>
          </View>
          <View style={styles.brand}>
            <Text style={[styles.brandKicker, days > 0 && styles.streak]}>{days > 0 ? `🔥 ${days}-DAY STREAK` : 'DAILY EXPERT CHALLENGE'}</Text>
            <Text accessibilityRole="header" style={styles.brandTitle}>Crosswords</Text>
          </View>
          <Pressable
            testID="settings-button"
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => { setOverlay('settings'); haptics.selection(); }}
            style={({ pressed }) => [styles.gearButton, pressed && styles.pressed]}
          >
            <GearIcon color={theme.pine} innerColor={theme.smallButton} />
          </Pressable>
        </View>

        <DayStrip schedule={schedule} dayIndex={dayIndex} solvedDays={solvedDays} width={contentWidth} compact={compact} disabled={!ready}
          styles={styles} onChoose={chooseStripDay} />

        <View style={styles.body} onLayout={(event) => setBodyHeight(event.nativeEvent.layout.height)}>
          <ScrollView key={ready ? day.dateKey : 'loading'} style={styles.puzzleScroll} showsVerticalScrollIndicator={false} alwaysBounceVertical={false} contentContainerStyle={[styles.bodyContent, { paddingHorizontal: side }, compact && styles.bodyCompact]}>
            <View onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
              <View style={styles.puzzleHeader}>
                <View style={styles.puzzleIntro}>
                  <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.puzzleTitle, compact && styles.puzzleTitleCompact]}>{puzzle.title}</Text>
                  <StatusLine meta={`${day.isToday ? 'TODAY · ' : ''}${dateCaps} · ${clock ? `⏱ ${clock}` : 'EXPERT'}`} today={day.isToday} message={message} styles={styles} />
                </View>
                {!solved && !settings.autoCheck && (
                  <IconButton testID="check-button" label="Check letters" onPress={check} styles={styles} active={gridFull && !activeMarks.length}>
                    <Text allowFontScaling={false} style={[styles.iconGlyph, gridFull && !activeMarks.length && styles.tileCurrentText]}>✓</Text>
                  </IconButton>
                )}
                {/* Not before the settings are there, so a hidden button does not flash up. */}
                {!solved && settingsLoaded && !settings.hideHints && (
                  <IconButton testID="hint-button" label="Hint" onPress={() => open('hint')} styles={styles}>
                    <BulbIcon color={theme.pine} />
                  </IconButton>
                )}
                <IconButton testID="word-button" label={foundWord ? 'Word of the Day, found' : 'Word of the Day'} styles={styles} active={foundWord} onPress={() => open('word')}>
                  <EasterEggIcon color={foundWord ? theme.tileCurrentText : theme.amber} innerColor={foundWord ? theme.gold : theme.smallButton} />
                </IconButton>
              </View>
            </View>

            <View style={styles.boardArea}>
              <Board puzzle={puzzle} selection={selection} letters={letters} marks={activeMarks} revealed={revealed} size={cellSize}
                solved={solved} colors={theme} onPick={pickCell} />
            </View>

            {solved && (
              <View style={styles.winCard} accessibilityLiveRegion="polite">
                <View style={styles.winBadge}><Text style={styles.winBadgeText}>✓</Text></View>
                <View style={styles.winText}>
                  <Text style={styles.winTitle}>{allSolved ? 'All caught up!' : 'Puzzle solved!'}</Text>
                  <Text style={styles.winCopy}>{allSolved ? `All ${schedule.length} expert puzzles solved.` : `${day.dayFull}’s expert grid is in the books.`}</Text>
                  {results && <Text testID="results" style={styles.winCopy}>{results}</Text>}
                </View>
              </View>
            )}

            {solved && (
              <View style={styles.winActions}>
                <SmallButton label="Play again" onPress={() => setOverlay('restart')} styles={styles} />
                {nextDay !== undefined && (
                  <Pressable accessibilityRole="button" onPress={() => chooseDay(nextDay)}
                    style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
                    <Text style={styles.primaryLabel}>Next puzzle  ›</Text>
                  </Pressable>
                )}
              </View>
            )}
          </ScrollView>

          {!solved && (
            <View style={[styles.clueCard, { marginHorizontal: side }, compact && styles.clueCardCompact]}>
              <Arrow direction={-1} onPress={() => move(-1)} styles={styles} />
              <Pressable
                testID="active-clue-button"
                accessibilityRole="button"
                accessibilityLiveRegion="polite"
                accessibilityState={{ disabled: !ready }}
                accessibilityLabel={selection.entry.clue}
                accessibilityHint={`Switches to ${selection.entry.direction === 'Across' ? 'Down' : 'Across'} on the current square`}
                disabled={!ready}
                onPress={flipDirection}
                style={({ pressed }) => [styles.clueContent, pressed && styles.clueContentPressed]}>
                <Text testID="active-clue" style={styles.clueText}>{selection.entry.clue}</Text>
                {showHint && <Text style={styles.clueHint}>Tap here to switch direction</Text>}
              </Pressable>
              <Arrow direction={1} onPress={() => move(1)} styles={styles} />
            </View>
          )}
        </View>

        {!solved && <Keyboard compact={compact} onLetter={typeKey} onErase={eraseKey} styles={styles} />}
      </View>

      {celebrationId > 0 && (
        <Celebration
          celebrationId={celebrationId}
          width={width}
          height={height}
          colors={theme.confetti}
          onDone={() => setCelebrationId(0)}
        />
      )}

      {overlay && (
        <View style={styles.overlay} accessibilityViewIsModal>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOverlay(null)} accessible={false} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitles}>
                <Text style={styles.brandKicker}>
                  {overlay === 'settings' ? 'PREFERENCES' : overlay === 'word' ? `MERRIAM-WEBSTER · ${dateCaps}` : dateCaps}
                </Text>
                <Text accessibilityRole="header" style={[styles.sheetTitle, overlay === 'word' && styles.wordSheetTitle]}>
                  {{ word: 'Word of the Day', settings: 'Settings', restart: 'Play again?', hint: 'Need a hint?' }[overlay]}
                </Text>
              </View>
              <SmallButton label="Close" onPress={() => setOverlay(null)} styles={styles} />
            </View>
            {overlay === 'word' ? (
              <WordCard word={puzzle.word} styles={styles} />
            ) : overlay === 'hint' ? (
              <>
                <Text style={styles.restartCopy}>{selection.entry.clue}</Text>
                <Pressable testID="reveal-letter" accessibilityRole="button" onPress={() => hint(false)} style={({ pressed }) => [styles.primaryButton, styles.restartButton, pressed && styles.pressed]}>
                  <Text style={styles.primaryLabel}>Reveal a letter</Text>
                </Pressable>
                <Pressable testID="reveal-word" accessibilityRole="button" onPress={() => hint(true)} style={({ pressed }) => [styles.smallButton, styles.secondButton, pressed && styles.pressed]}>
                  <Text style={styles.smallButtonLabel}>Reveal the whole word</Text>
                </Pressable>
              </>
            ) : overlay === 'settings' ? (
              <ScrollView style={styles.settings} showsVerticalScrollIndicator={false} alwaysBounceVertical={false} contentContainerStyle={styles.settingsBody}>
                <VibeChoice value={themeMode} onChoose={setThemeMode} emojiSize={width < 350 ? 13 : 18} styles={styles} />

                <Toggle testID="auto-check-toggle" label="Auto-check letters" description="Automatically highlights wrong letters as you type."
                  on={settings.autoCheck} onPress={toggleAutoCheck} styles={styles} />
                <Toggle testID="timer-toggle" label="Show timer" description="How long each puzzle takes you, from your first letter."
                  on={!settings.hideTimer} onPress={toggleTimer} styles={styles} />
                <Toggle testID="hints-toggle" label="Show hints" description="The light bulb button, which reveals a letter or a word."
                  on={!settings.hideHints} onPress={toggleHints} styles={styles} />
              </ScrollView>
            ) : (
              <>
                <Text style={styles.restartCopy}>This clears the letters in this day’s puzzle. Your other days stay as they are.</Text>
                <Pressable accessibilityRole="button" onPress={restart} style={({ pressed }) => [styles.primaryButton, styles.restartButton, pressed && styles.pressed]}>
                  <Text style={styles.primaryLabel}>Restart puzzle</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** A setting that is on or off. */
function Toggle({ testID, label, description, on, onPress, styles }: {
  testID: string; label: string; description: string; on: boolean; onPress: () => void; styles: Styles;
}) {
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.settingToggleRow, pressed && styles.pressed]}>
      <View style={styles.settingToggleText}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingDescription}>{description}</Text>
      </View>
      <View style={[styles.toggleTrack, on && styles.toggleTrackOn]}>
        <View style={[styles.toggleThumb, on && styles.toggleThumbOn]} />
      </View>
    </Pressable>
  );
}

/** The letters on the little board of each vibe. The second one is the current square, and the word goes on to the right. */
const SAMPLE = ['A', 'B', 'C'];

/** Every vibe as a card in its own colors. */
function VibeChoice({ value, onChoose, emojiSize, styles }: { value: ThemeMode; onChoose: (id: ThemeMode) => void; emojiSize: number; styles: Styles }) {
  return (
    <View style={styles.settingSection}>
      <Text style={styles.settingLabel}>Vibe</Text>
      <View style={styles.vibes}>
        {vibes.map(({ id, label, emojis }) => {
          const colors = themes[id];
          const chosen = id === value;
          return (
            <Pressable
              key={id}
              testID={`theme-${id}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              accessibilityLabel={`Vibe: ${label}`}
              onPress={() => onChoose(id)}
              style={({ pressed }) => [styles.vibe, { backgroundColor: colors.paper }, chosen && styles.vibeChosen, pressed && styles.pressed]}
            >
              <View style={[styles.vibeBoard, { backgroundColor: colors.boardFrame }]}>
                {SAMPLE.map((letter, index) => (
                  <View key={letter} style={[styles.vibeSquare, { backgroundColor: [colors.white, colors.gold, colors.sage][index] }]}>
                    <Text allowFontScaling={false} style={[styles.vibeLetter, { color: index === 1 ? colors.tileCurrentText : colors.pine }]}>{letter}</Text>
                  </View>
                ))}
              </View>
              <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.vibeEmojis, { fontSize: emojiSize }]}>{emojis}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function GearIcon({ color, innerColor }: { color: string; innerColor: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      {[0, 45, 90, 135].map((deg) => (
        <View
          key={deg}
          style={{
            position: 'absolute',
            width: 4,
            height: 18,
            borderRadius: 1.5,
            backgroundColor: color,
            transform: [{ rotate: `${deg}deg` }],
          }}
        />
      ))}
      <View
        style={{
          width: 13,
          height: 13,
          borderRadius: 6.5,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: 5.5,
            height: 5.5,
            borderRadius: 2.75,
            backgroundColor: innerColor,
          }}
        />
      </View>
    </View>
  );
}

function EasterEggIcon({ color, innerColor }: { color: string; innerColor: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View
        style={{
          width: 16,
          height: 20,
          borderTopLeftRadius: 8,
          borderTopRightRadius: 8,
          borderBottomLeftRadius: 7,
          borderBottomRightRadius: 7,
          backgroundColor: color,
          overflow: 'hidden',
          alignItems: 'center',
        }}
      >
        <View style={{ position: 'absolute', top: 4.5, left: 0, right: 0, height: 1.5, backgroundColor: innerColor }} />
        <View style={{ position: 'absolute', top: 8.7, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' }}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={{
                width: 2.6,
                height: 2.6,
                backgroundColor: innerColor,
                transform: [{ rotate: '45deg' }],
              }}
            />
          ))}
        </View>
        <View style={{ position: 'absolute', top: 14, left: 0, right: 0, height: 1.5, backgroundColor: innerColor }} />
      </View>
    </View>
  );
}

function BulbIcon({ color }: { color: string }) {
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center' }} accessible={false}>
      <View style={{ width: 13, height: 13, borderRadius: 6.5, borderWidth: 2.2, borderColor: color }} />
      <View style={{ width: 7, height: 2, marginTop: 0.5, backgroundColor: color }} />
      <View style={{ width: 7, height: 2, marginTop: 1, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

function IconButton({ label, testID, onPress, styles, active, children }: {
  label: string; testID: string; onPress: () => void; styles: Styles; active?: boolean; children: ReactNode;
}) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress}
      style={({ pressed }) => [styles.gearButton, active && styles.gearButtonActive, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

/** The date, which gives its place to a message for as long as there is one. It keeps its height, so the board stays still. */
function StatusLine({ meta, today, message, styles }: { meta: string; today: boolean; message: Message | null; styles: Styles }) {
  const shown = useRef(new Animated.Value(0)).current;
  const [last, setLast] = useState<Message | null>(message);
  const visible = message !== null;
  if (message && (message.text !== last?.text || message.error !== last?.error)) setLast(message);

  useEffect(() => {
    const fade = Animated.timing(shown, { toValue: visible ? 1 : 0, duration: visible ? 160 : 400, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [shown, visible]);

  return (
    <View>
      <Animated.Text numberOfLines={1} style={[styles.dayMeta, today && styles.dayMetaToday, { opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        {meta}
      </Animated.Text>
      <Animated.Text numberOfLines={1} accessibilityLiveRegion="polite" accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        style={[styles.message, last?.error && styles.feedbackError, { opacity: shown }]}>
        {last?.text}
      </Animated.Text>
    </View>
  );
}

/** Every available day in a row that scrolls sideways, with today at the right end. Memoized, so typing does not draw it again. */
const DayStrip = memo(function DayStrip({ schedule, dayIndex, solvedDays, width, compact, disabled, styles, onChoose }: {
  schedule: ScheduledDay[]; dayIndex: number; solvedDays: string; width: number; compact: boolean; disabled: boolean; styles: Styles;
  onChoose: (index: number) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  // Six and a half days fit, so the day that is cut off shows that there are more.
  const tabWidth = Math.floor(width / 6.5) - DAY_GAP;
  const end = STRIP_PADDING * 2 + schedule.length * (tabWidth + DAY_GAP) - DAY_GAP - width;
  // The chosen day goes in the middle, as far as the ends of the strip allow.
  const offset = Math.max(0, Math.min(end, STRIP_PADDING + dayIndex * (tabWidth + DAY_GAP) - (width - tabWidth) / 2));

  // Only where the strip starts: a new value here would jump to a tapped day instead of gliding to it.
  const [start] = useState({ x: offset, y: 0 });

  useEffect(() => {
    scroll.current?.scrollTo({ x: offset, animated: true });
  }, [offset]);

  return (
    <View style={[styles.dayWrap, { width }]}>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentOffset={start}
        onContentSizeChange={() => scroll.current?.scrollTo({ x: offset, animated: false })}
        accessibilityRole="tablist" contentContainerStyle={styles.dayRow}>
        {schedule.map((item, index) => {
          const active = index === dayIndex;
          const done = solvedDays[index] === '1';
          return (
            <Pressable key={item.dateKey} testID={`day-${item.dateKey}`} accessibilityRole="tab"
              accessibilityState={{ selected: active, disabled }}
              accessibilityLabel={`${item.isToday ? 'Today, ' : ''}${item.dayFull}, ${item.dateLabel}, ${item.puzzle.title}${done ? ', solved' : ''}`}
              disabled={disabled} onPress={() => onChoose(index)}
              style={({ pressed }) => [
                styles.dayTab,
                { width: tabWidth },
                compact && styles.dayTabCompact,
                done && !active && styles.dayTabSolved,
                item.isToday && !active && styles.dayTabToday,
                active && styles.dayTabActive,
                pressed && styles.pressed,
              ]}>
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.dayShort, item.isToday && !active && styles.dayShortToday, active && styles.dayShortActive]}>
                {item.dayShort.toUpperCase()}
              </Text>
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.dayNum, done && !active && styles.dayNumSolved, active && styles.dayNumActive]}>
                {item.dayNumber === 1 ? item.dateLabel : item.dayNumber}
              </Text>
              <View style={styles.dayStatus}>
                {done ? (
                  <Text allowFontScaling={false} style={[styles.dayCheck, active && styles.dayCheckActive]}>✓</Text>
                ) : item.isToday ? (
                  <View style={[styles.todayDot, active && styles.todayDotActive]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});

function WordCard({ word, styles }: { word: WordOfTheDay; styles: Styles }) {
  return (
    <ScrollView style={styles.wordCard} contentContainerStyle={styles.wordBody}>
      <View>
        <Text testID="word-of-the-day" style={styles.wordName}>{word.word}</Text>
        <Text style={styles.wordMeta}>{word.partOfSpeech}  ·  {word.pronunciation}</Text>
      </View>
      <Text style={styles.wordMeaning}>{word.meaning}</Text>
      <Text style={styles.wordExample}>“{word.example}”</Text>
      <View style={styles.wordOrigin}>
        <Text style={styles.brandKicker}>DID YOU KNOW?</Text>
        <Text style={styles.wordOriginText}>{word.origin}</Text>
      </View>
    </ScrollView>
  );
}

function Arrow({ direction, onPress, styles }: { direction: -1 | 1; onPress: () => void; styles: Styles }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={direction < 0 ? 'Previous clue' : 'Next clue'} onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
      <Text style={styles.arrowGlyph}>{direction < 0 ? '‹' : '›'}</Text>
    </Pressable>
  );
}

function SmallButton({ label, onPress, styles }: { label: string; onPress: () => void; styles: Styles }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}>
      <Text style={styles.smallButtonLabel}>{label}</Text>
    </Pressable>
  );
}

/** Memoized, so typing only redraws the key that is touched. */
const Keyboard = memo(function Keyboard({ compact, onLetter, onErase, styles }: {
  compact: boolean; onLetter: (letter: string) => void; onErase: () => void; styles: Styles;
}) {
  const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  return (
    <View style={[styles.keyboard, compact && styles.keyboardCompact]}>
      {rows.map((row, index) => (
        <View key={row} style={[styles.keyRow, compact && styles.keyRowCompact, index === 1 && styles.middleKeyRow]}>
          {index === 2 && <View style={styles.keySpace} />}
          {Array.from(row, (letter) => <Key key={letter} label={letter} onPress={() => onLetter(letter)} styles={styles} />)}
          {index === 2 && <Key label="⌫" name="Delete letter" action onPress={onErase} styles={styles} />}
        </View>
      ))}
    </View>
  );
});

/**
 * Types as soon as a finger lands. Not a Pressable: that waits for the finger to lift, and ignores a second
 * thumb while the first one is still down.
 */
function Key({ label, name, onPress, action, styles }: {
  label: string; name?: string; onPress: () => void; action?: boolean; styles: Styles;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <View accessible accessibilityRole="button" accessibilityLabel={name ?? label} testID={action ? undefined : `key-${label}`}
      // TalkBack sends an action instead of a touch. VoiceOver sends a touch.
      accessibilityActions={activate} onAccessibilityAction={onPress}
      onTouchStart={() => { setPressed(true); onPress(); }} onTouchEnd={() => setPressed(false)} onTouchCancel={() => setPressed(false)}
      style={[styles.key, action && styles.keyAction, pressed && styles.keyPressed]}>
      <Text allowFontScaling={false} style={[styles.keyLabel, action && styles.keyActionLabel, pressed && styles.tileCurrentText]}>{label}</Text>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.paper },
    main: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
    masthead: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingTop: 6, paddingBottom: 10, marginRight: 56 },
    mastheadCompact: { paddingTop: 3, paddingBottom: 6 },
    mark: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.markBg, justifyContent: 'center', alignItems: 'center', gap: 2 },
    markRow: { flexDirection: 'row', gap: 2 },
    markCream: { width: 7, height: 7, backgroundColor: colors.markCream, borderRadius: 1 },
    markGold: { width: 7, height: 7, backgroundColor: colors.gold, borderRadius: 1 },
    markEmpty: { width: 7, height: 7 },
    brand: { flex: 1, flexShrink: 1 },
    brandKicker: { fontFamily: sans, color: colors.muted, fontWeight: '800', fontSize: 9, letterSpacing: 1.65 },
    streak: { color: colors.amber },
    brandTitle: { fontFamily: serif, fontSize: 27, lineHeight: 31, fontWeight: '700', color: colors.pine },
    gearButton: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.smallButton, alignItems: 'center', justifyContent: 'center' },
    gearButtonActive: { backgroundColor: colors.gold },
    dayWrap: { alignSelf: 'center', backgroundColor: colors.dayWrap, borderRadius: 14, overflow: 'hidden' },
    dayRow: { gap: DAY_GAP, padding: STRIP_PADDING },
    dayTab: { minHeight: 48, paddingVertical: 4, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', gap: 1, borderRadius: 10 },
    dayTabCompact: { minHeight: 44, paddingVertical: 3 },
    dayTabToday: { backgroundColor: colors.dayTabToday, borderWidth: 1, borderColor: colors.dayTabTodayBorder },
    dayTabSolved: { backgroundColor: colors.dayTabSolved },
    dayTabActive: { backgroundColor: colors.activeTabBg },
    dayShort: { fontFamily: sans, fontWeight: '800', fontSize: 9, letterSpacing: 0.4, color: colors.muted, includeFontPadding: false },
    dayShortToday: { color: colors.amber },
    dayShortActive: { color: colors.dayShortActive },
    dayNum: { fontFamily: sans, fontVariant: ['tabular-nums'], fontWeight: '800', fontSize: 13, color: colors.pine, includeFontPadding: false },
    dayNumSolved: { color: colors.dayNumSolved },
    dayNumActive: { color: colors.activeTabText },
    dayStatus: { height: 10, justifyContent: 'center' },
    dayCheck: { fontFamily: sans, fontSize: 9, lineHeight: 10, fontWeight: '800', color: colors.dayNumSolved, includeFontPadding: false },
    dayCheckActive: { color: colors.activeTabSolvedText },
    todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.todayDot },
    todayDotActive: { backgroundColor: colors.todayDotActive },
    body: { flex: 1 },
    puzzleScroll: { flex: 1 },
    bodyContent: { flexGrow: 1, paddingTop: 9, paddingBottom: 8, gap: 8 },
    bodyCompact: { paddingTop: 6, paddingBottom: 6, gap: 6 },
    puzzleHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    puzzleIntro: { flex: 1 },
    dayMeta: { fontFamily: sans, color: colors.muted, fontWeight: '800', fontSize: 10, lineHeight: 16, letterSpacing: 1.1, marginTop: 1 },
    dayMetaToday: { color: colors.amber },
    puzzleTitle: { fontFamily: serif, fontSize: 24, fontWeight: '700', color: colors.pine },
    puzzleTitleCompact: { fontSize: 21 },
    message: { fontFamily: sans, position: 'absolute', left: 0, right: 0, top: 1, fontSize: 12, lineHeight: 16, color: colors.pine, fontWeight: '700' },
    iconGlyph: { fontFamily: sans, color: colors.pine, fontSize: 18, fontWeight: '800', includeFontPadding: false },
    boardArea: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
    tileCurrentText: { color: colors.tileCurrentText },
    clueCard: { flexDirection: 'row', alignItems: 'center', minHeight: 60, marginBottom: 8, borderRadius: 13, borderColor: colors.line, borderWidth: 1, backgroundColor: colors.white },
    clueCardCompact: { minHeight: 54, marginBottom: 6 },
    clueContent: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', gap: 2, marginVertical: 2, paddingVertical: 5, paddingHorizontal: 6, borderRadius: 9 },
    clueContentPressed: { backgroundColor: colors.cluePressed, opacity: 0.85 },
    clueText: { fontFamily: sans, color: colors.pine, fontSize: 15, lineHeight: 20, fontWeight: '600' },
    clueHint: { fontFamily: sans, color: colors.muted, fontSize: 11, lineHeight: 14 },
    arrow: { minWidth: 42, minHeight: 44, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center' },
    arrowGlyph: { fontFamily: sans, color: colors.pine, fontSize: 30, lineHeight: 33, fontWeight: '400', includeFontPadding: false },
    smallButton: { minHeight: 42, borderRadius: 9, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, backgroundColor: colors.smallButton },
    smallButtonLabel: { fontFamily: sans, color: colors.pine, fontSize: 12, fontWeight: '800' },
    feedbackError: { color: colors.red },
    keyboard: { backgroundColor: colors.keyboard, borderTopWidth: 1, borderColor: colors.line, gap: 5, paddingHorizontal: 6, paddingTop: 8, paddingBottom: 5 },
    keyboardCompact: { paddingTop: 5, paddingBottom: 3, gap: 4 },
    keyRow: { flexDirection: 'row', gap: 4, height: 45 },
    keyRowCompact: { height: 39 },
    middleKeyRow: { marginHorizontal: '4.8%' },
    key: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderRadius: 7, borderWidth: 1, borderColor: colors.line },
    keyAction: { flex: 1.45, backgroundColor: colors.keyAction },
    keySpace: { flex: 1.45 },
    keyPressed: { backgroundColor: colors.gold, borderColor: colors.gold },
    keyLabel: { fontFamily: sans, width: '100%', textAlign: 'center', color: colors.pine, fontSize: 16, fontWeight: '700', includeFontPadding: false },
    keyActionLabel: { fontSize: 21 },
    pressed: { opacity: 0.64 },
    winCard: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 13, backgroundColor: colors.winCardBg, borderRadius: 13 },
    winBadge: { width: 37, height: 37, borderRadius: 19, backgroundColor: colors.winBadgeBg, alignItems: 'center', justifyContent: 'center' },
    winBadgeText: { fontFamily: sans, color: colors.winBadgeText, fontSize: 21, fontWeight: '800' },
    winText: { flex: 1 },
    winTitle: { color: colors.winCardTitle, fontFamily: serif, fontSize: 22, fontWeight: '700' },
    winCopy: { fontFamily: sans, color: colors.winCardCopy, fontSize: 13, marginTop: 2 },
    winActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
    primaryButton: { backgroundColor: colors.primaryBtnBg, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingHorizontal: 14, minHeight: 46 },
    primaryLabel: { fontFamily: sans, fontSize: 14, fontWeight: '800', color: colors.primaryBtnText },
    overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.overlay, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 55 },
    sheet: { backgroundColor: colors.paper, borderRadius: 19, padding: 17, width: '100%', maxWidth: 440, maxHeight: '84%' },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 9 },
    sheetTitles: { flex: 1 },
    sheetTitle: { fontFamily: serif, fontSize: 28, fontWeight: '700', color: colors.pine },
    wordSheetTitle: { fontSize: 18, lineHeight: 22, marginTop: 2 },
    wordCard: { flexGrow: 0, flexShrink: 1 },
    wordBody: { gap: 12 },
    wordName: { fontFamily: serif, fontSize: 34, lineHeight: 42, fontWeight: '700', color: colors.amber },
    wordMeta: { fontFamily: sans, fontSize: 13, lineHeight: 18, color: colors.muted, fontWeight: '600' },
    wordMeaning: { fontFamily: sans, fontSize: 17, lineHeight: 24, color: colors.pine, fontWeight: '600' },
    wordExample: { fontFamily: serif, fontSize: 16, lineHeight: 23, fontStyle: 'italic', color: colors.muted },
    wordOrigin: { gap: 5, padding: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
    wordOriginText: { fontFamily: sans, fontSize: 14, lineHeight: 20, color: colors.pine },
    restartCopy: { fontFamily: sans, color: colors.muted, fontSize: 15, lineHeight: 21 },
    restartButton: { marginTop: 16, alignSelf: 'stretch' },
    secondButton: { marginTop: 10, minHeight: 46 },
    settings: { flexGrow: 0, flexShrink: 1 },
    settingsBody: { gap: 14, paddingTop: 2 },
    settingSection: { gap: 8 },
    settingLabel: { fontFamily: sans, fontSize: 15, fontWeight: '700', color: colors.pine },
    settingDescription: { fontFamily: sans, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 2 },
    vibes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    vibe: { flexGrow: 1, flexBasis: '45%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 7, borderRadius: 12, borderWidth: 2, borderColor: colors.line },
    vibeChosen: { borderColor: colors.primaryBtnBg },
    vibeBoard: { flexDirection: 'row', gap: 1, padding: 1, borderRadius: 3 },
    vibeSquare: { width: 14, height: 17, alignItems: 'center', justifyContent: 'center' },
    vibeLetter: { fontFamily: sans, width: '100%', textAlign: 'center', fontSize: 10, fontWeight: '700', includeFontPadding: false },
    vibeEmojis: { flex: 1, textAlign: 'center' },
    settingToggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
    settingToggleText: { flex: 1 },
    toggleTrack: { width: 48, height: 28, borderRadius: 14, backgroundColor: colors.toggleTrackOff, padding: 3, justifyContent: 'center' },
    toggleTrackOn: { backgroundColor: colors.toggleTrackOn },
    toggleThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.toggleThumb },
    toggleThumbOn: { alignSelf: 'flex-end' },
  });
}
