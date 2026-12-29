/** The pages round the play: the title, setting a round up, the menu of a round, and how to play. */
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { LEVELS, type Level } from '../sim/clubs';
import { toPar, totals, type Round } from '../sim/round';
import { HOLES, bestKey, type Holes, type Save, type Settings } from '../sim/save';
import { WEATHERS, type Weather } from '../sim/weather';
import { Choice, Wide } from './Buttons';
import { Scorecard } from './Cards';
import { EDGE, FAINT, GOLD, INK, MUTED, PANEL, PAPER, SOLID } from './theme';

const LEVEL_WORDS: Record<Level['id'], string> = {
  casual: 'A wide window for the strike. The line allows for the wind and shows how a putt breaks.',
  pro: 'A tighter window. You judge the wind yourself, and only the start of a putt is shown.',
  tour: 'A quick swing and a small window. No line for a putt. The wind blows harder.',
};

const UNITS = [
  { id: 'yards' as const, name: 'Yards' },
  { id: 'metres' as const, name: 'Metres' },
];
const SOUND = [
  { id: 'on' as const, name: 'Sound on' },
  { id: 'off' as const, name: 'Sound off' },
];
const WEATHER_CHOICES: ReadonlyArray<{ id: Weather['id'] | 'any'; name: string }> = [...WEATHERS.map((one) => ({ id: one.id, name: one.name })), { id: 'any', name: 'Surprise me' }];

export interface TitleProps {
  insets: Insets;
  /** Of the screen, in points. */
  width: number;
  /** From 0 to 1 while the course is made ready, then null. */
  loading: number | null;
  save: Save;
  /** A round that can be played on. */
  resume: Round | null;
  onResume: () => void;
  onNew: () => void;
  onOutfit: () => void;
  onHow: () => void;
}

/** The first page: the name of the game over the course. */
export function Title({ insets, width, loading, save, resume, onResume, onNew, onOutfit, onHow }: TitleProps) {
  const best = save.bests[bestKey(save.settings.holes, save.settings.level)];
  const sum = resume ? totals(resume.cards) : null;
  // The name is as large as the screen is wide.
  const size = Math.max(30, Math.min(64, (width - insets.left - insets.right - 48) / 6.7));
  return (
    <View style={[StyleSheet.absoluteFill, styles.title, { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 22, paddingLeft: insets.left + 24, paddingRight: insets.right + 24 }]} pointerEvents="box-none">
      <View pointerEvents="none">
        <Text style={[styles.name, { fontSize: size, lineHeight: size * 1.04 }]} numberOfLines={1}>
          DRIFTWOOD
        </Text>
        <Text style={[styles.name, styles.nameSecond, { fontSize: size, lineHeight: size * 1.04 }]} numberOfLines={1}>
          DUNES
        </Text>
        <Text style={styles.slogan}>Eighteen holes by the sea</Text>
      </View>
      {loading !== null ? (
        <View style={styles.loading} testID="loading">
          <Text style={styles.loadingWords}>Mowing the greens…</Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(Math.max(0.03, loading) * 100)}%` }]} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          {resume && sum ? (
            <Wide
              label="Continue the round"
              note={`Hole ${resume.setup.holes[resume.at]! + 1}${sum.holes > 0 ? ` · ${toPar(sum.strokes, sum.par)} after ${sum.holes}` : ''}`}
              testID="continue"
              tone="go"
              onPress={onResume}
            />
          ) : null}
          <Wide label="New round" testID="new-round" tone={resume ? undefined : 'go'} onPress={onNew} />
          <View style={styles.row}>
            <View style={styles.grow}>
              <Wide label="Outfit" testID="outfit" onPress={onOutfit} />
            </View>
            <View style={styles.grow}>
              <Wide label="How to play" testID="how" onPress={onHow} />
            </View>
          </View>
          {best ? <Text style={styles.bestLine}>{`Best ${HOLES.find((one) => one.id === save.settings.holes)!.name.toLowerCase()}, ${LEVELS.find((one) => one.id === save.settings.level)!.name}: ${best.strokes} (${toPar(best.strokes, best.par)})`}</Text> : null}
        </View>
      )}
    </View>
  );
}

/** A page that says why there is no game to play. */
function Sorry({ words, testID }: { words: string; testID: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.none]} testID={testID}>
      <Text style={styles.noneTitle}>Driftwood Dunes</Text>
      <Text style={styles.noneWords}>{words}</Text>
    </View>
  );
}

/** Shown when the phone cannot draw in 3D. */
export function NoPicture() {
  return <Sorry words="This phone cannot draw the course in 3D, so the game cannot be played here." testID="no-3d" />;
}

/** Shown when the course itself could not be read. */
export function NoCourse() {
  return <Sorry words="The course could not be loaded. Close the game and open it again." testID="no-course" />;
}

/**
 * A page that comes up from the bottom. What does not fit can be scrolled; the `footer` holds the way on,
 * and is always in sight.
 */
function Sheet({ insets, title, children, footer, testID }: { insets: Insets; title: string; children: ReactNode; footer?: ReactNode; testID: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.shade]}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]} testID={testID}>
        <Text style={[styles.sheetTitle, { paddingLeft: insets.left + 20 }]}>{title}</Text>
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.sheetBody, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>{footer}</View> : null}
      </View>
    </View>
  );
}

function Label({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

export interface SetupProps {
  insets: Insets;
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  onStart: () => void;
  onBack: () => void;
}

/** Choosing a round: the holes, the level and the weather. */
export function Setup({ insets, settings, onChange, onStart, onBack }: SetupProps) {
  const weather = WEATHERS.find((one) => one.id === settings.weather);
  return (
    <Sheet
      insets={insets}
      title="New round"
      testID="setup"
      footer={
        <View style={styles.row}>
          <View style={styles.grow}>
            <Wide label="Back" testID="setup-back" onPress={onBack} />
          </View>
          <View style={styles.growMore}>
            <Wide label="Tee off" testID="tee-off" tone="go" onPress={onStart} />
          </View>
        </View>
      }
    >
      <Label>HOLES</Label>
      <Choice options={HOLES} value={settings.holes} onChange={(holes: Holes) => onChange({ holes })} testID="holes" columns={2} />
      <Label>LEVEL</Label>
      <Choice options={LEVELS} value={settings.level} onChange={(level: Level['id']) => onChange({ level })} testID="level" />
      <Text style={styles.words}>{LEVEL_WORDS[settings.level]}</Text>
      <Label>WEATHER</Label>
      <Choice options={WEATHER_CHOICES} value={settings.weather} onChange={(next) => onChange({ weather: next })} testID="weather" columns={2} />
      <Text style={styles.words}>{weather ? weather.blurb : 'Whatever the day brings.'}</Text>
      <Label>DISTANCES</Label>
      <Choice options={UNITS} value={settings.units} onChange={(units) => onChange({ units })} testID="units" />
    </Sheet>
  );
}

export interface PauseProps {
  insets: Insets;
  round: Round;
  pars: number[];
  settings: Settings;
  canRelief: boolean;
  onChange: (change: Partial<Settings>) => void;
  onResume: () => void;
  onRelief: () => void;
  onHow: () => void;
  onQuit: () => void;
}

/** The menu of a round: the card so far, and what else there is to do. */
export function Pause({ insets, round, pars, settings, canRelief, onChange, onResume, onRelief, onHow, onQuit }: PauseProps) {
  const sum = totals(round.cards);
  return (
    <Sheet insets={insets} title={sum.holes > 0 ? `Scorecard · ${toPar(sum.strokes, sum.par)} after ${sum.holes}` : 'Scorecard'} testID="pause" footer={<Wide label="Back to the round" testID="resume" tone="go" onPress={onResume} />}>
      <Scorecard holes={round.setup.holes} pars={pars} cards={round.cards} />
      {canRelief ? <Wide label="Play the last shot again" note="For a ball that cannot be played: one penalty stroke" testID="relief" onPress={onRelief} /> : null}
      <Choice options={UNITS} value={settings.units} onChange={(units) => onChange({ units })} testID="units" />
      <Choice options={SOUND} value={settings.sound ? 'on' : 'off'} onChange={(sound) => onChange({ sound: sound === 'on' })} testID="sound" />
      <Wide label="How to play" testID="how" onPress={onHow} />
      <Wide label="Leave the round" note="It is kept: you can go on later" testID="quit" onPress={onQuit} />
    </Sheet>
  );
}

function Step({ number, title, words }: { number: string; title: string; words: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepNumber}>{number}</Text>
      </View>
      <View style={styles.grow}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.stepWords}>{words}</Text>
      </View>
    </View>
  );
}

/** A small drawing of the meter, to go with the words about it. */
function MeterDrawing() {
  return (
    <View style={styles.drawing} accessibilityLabel="The swing meter">
      <View style={styles.drawTrack}>
        <View style={styles.drawWindow} />
        <View style={styles.drawBest} />
        <View style={styles.drawBall} />
        <View style={styles.drawFill} />
        <View style={styles.drawMark} />
      </View>
      <View style={styles.drawWords}>
        <Text style={[styles.drawWord, { left: '13%' }]}>3 · the ball</Text>
        <Text style={[styles.drawWord, { right: '2%' }]}>2 · your power</Text>
      </View>
    </View>
  );
}

/** How the game is played, in a few lines. */
export function How({ insets, onBack }: { insets: Insets; onBack: () => void }) {
  return (
    <Sheet insets={insets} title="How to play" testID="how-sheet" footer={<Wide label="Got it" testID="how-back" tone="go" onPress={onBack} />}>
      <Step number="1" title="Aim" words="The caddie hands you a club and sets a mark. Drag on the course to move the mark: sideways to turn, up and down for distance. The line shows the flight. Open the hole map to plan a whole hole." />
      <Step number="2" title="Three taps make a swing" words="Tap SWING to start. The bar fills: tap again as it reaches the gold mark, and that is your power. Then a line runs back to the ball: tap as it gets there." />
      <MeterDrawing />
      <Step number="3" title="Timing is everything" words="Strike early and the club face closes: the ball goes left. Late, and it goes right. The tempo down to the ball is always the same, so it can be learned." />
      <Step number="4" title="Play the course" words="Wind pushes the ball, more the higher it flies. Rough and sand take distance. A ball above your feet draws, below them it fades. Check the arrow and the caddie's line before every shot." />
      <Step number="5" title="On the green" words="The mark is where the putt would stop on flat ground. The beads on the lines run downhill: aim uphill of the hole and let the slope bring the ball back." />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { justifyContent: 'space-between' },
  name: { color: PAPER, fontSize: 58, fontWeight: '900', letterSpacing: 1.5, textShadowColor: 'rgba(5, 25, 18, 0.55)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 3 } },
  nameSecond: { color: GOLD },
  slogan: { color: PAPER, fontSize: 17, fontWeight: '700', letterSpacing: 0.5, marginTop: 2, textShadowColor: 'rgba(5, 25, 18, 0.7)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  actions: { gap: 10 },
  bestLine: { color: PAPER, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 2, textShadowColor: 'rgba(5, 25, 18, 0.8)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  loading: { backgroundColor: PANEL, borderRadius: 16, borderWidth: 1, borderColor: EDGE, padding: 16, gap: 10 },
  loadingWords: { color: PAPER, fontSize: 15, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(247, 242, 227, 0.16)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: GOLD },
  none: { backgroundColor: SOLID, alignItems: 'center', justifyContent: 'center', padding: 32 },
  noneTitle: { color: PAPER, fontSize: 28, fontWeight: '900' },
  noneWords: { color: MUTED, fontSize: 16, textAlign: 'center', marginTop: 10, lineHeight: 22 },
  shade: { backgroundColor: 'rgba(4, 16, 12, 0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: SOLID, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: EDGE, paddingTop: 18 },
  sheetTitle: { color: PAPER, fontSize: 22, fontWeight: '900', paddingRight: 20, marginBottom: 6 },
  scroll: { flexGrow: 0 },
  sheetBody: { gap: 10, paddingBottom: 6, paddingTop: 4 },
  label: { color: GOLD, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginTop: 6, marginBottom: -4 },
  words: { color: MUTED, fontSize: 13, lineHeight: 18, marginTop: -3 },
  footer: { paddingTop: 10 },
  row: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
  growMore: { flex: 2 },
  step: { flexDirection: 'row', gap: 12 },
  stepBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumber: { color: INK, fontSize: 15, fontWeight: '900' },
  stepTitle: { color: PAPER, fontSize: 16, fontWeight: '800' },
  stepWords: { color: MUTED, fontSize: 13.5, lineHeight: 19, marginTop: 1 },
  drawing: { marginLeft: 40, marginVertical: 2 },
  drawTrack: { height: 20, borderRadius: 10, backgroundColor: 'rgba(0, 0, 0, 0.45)', borderWidth: 1, borderColor: EDGE, overflow: 'hidden' },
  drawWindow: { position: 'absolute', left: '11%', width: '26%', top: 0, bottom: 0, backgroundColor: 'rgba(60, 170, 135, 0.7)' },
  drawBest: { position: 'absolute', left: '21%', width: '6%', top: 0, bottom: 0, backgroundColor: '#A6F2C6' },
  drawBall: { position: 'absolute', left: '24%', width: 2, top: 0, bottom: 0, backgroundColor: '#FFFFFF' },
  drawFill: { position: 'absolute', left: '24.6%', width: '48%', top: 0, bottom: 0, backgroundColor: 'rgba(247, 242, 227, 0.55)' },
  drawMark: { position: 'absolute', left: '80%', width: 3, top: 0, bottom: 0, backgroundColor: GOLD },
  drawWords: { height: 16, marginTop: 3 },
  drawWord: { position: 'absolute', color: FAINT, fontSize: 10.5, fontWeight: '700' },
});
