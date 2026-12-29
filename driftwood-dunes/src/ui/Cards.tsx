/** The scorecard, and the cards that come up when a hole or a round is done. */
import { StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { LEVELS } from '../sim/clubs';
import { scoreName, toPar, totals, type Card, type Round } from '../sim/round';
import { HOLES, type Holes } from '../sim/save';
import { WEATHERS } from '../sim/weather';
import { Wide } from './Buttons';
import { far, type Units } from './format';
import { EDGE, FAINT, FLAG, GOLD, INK, MUTED, PANEL, PAPER } from './theme';

/** The color of a score on a hole: gold under par, plain for par, warmer the more over. */
function scoreColor(strokes: number, par: number): string {
  const over = strokes - par;
  return over < 0 ? GOLD : over === 0 ? PAPER : over === 1 ? '#FFC58F' : '#FF9A7A';
}

function Row({ label, cells, sum, bold, colors }: { label: string; cells: string[]; sum: string; bold?: boolean; colors?: Array<string | null> }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && styles.rowLabelBold]} numberOfLines={1}>
        {label}
      </Text>
      {cells.map((cell, i) => (
        <Text key={i} style={[styles.cell, bold && styles.rowBold, colors?.[i] ? { color: colors[i]! } : null]}>
          {cell}
        </Text>
      ))}
      <Text style={[styles.sum, bold && styles.rowBold]}>{sum}</Text>
    </View>
  );
}

/** The card of a round: every hole with its par and, once it is played, its score. */
export function Scorecard({ holes, pars, cards }: { holes: number[]; pars: number[]; cards: ReadonlyArray<Card> }) {
  const blocks: number[][] = [];
  for (let i = 0; i < holes.length; i += 9) blocks.push(holes.slice(i, i + 9));
  const scoreOf = (hole: number): Card | undefined => cards.find((card) => card.hole === hole);
  return (
    <View style={styles.scorecard} testID="scorecard">
      {blocks.map((block, index) => {
        const played = block.map(scoreOf);
        const strokes = played.reduce((sum, card) => sum + (card?.strokes ?? 0), 0);
        return (
          <View key={index} style={styles.block}>
            <Row label="Hole" cells={block.map((hole) => String(hole + 1))} sum={blocks.length > 1 ? (index === 0 ? 'Out' : 'In') : 'Tot'} />
            <Row label="Par" cells={block.map((hole) => String(pars[hole]))} sum={String(block.reduce((sum, hole) => sum + pars[hole]!, 0))} />
            <Row
              label="Score"
              bold
              cells={played.map((card) => (card ? String(card.strokes) : '·'))}
              colors={played.map((card) => (card ? scoreColor(card.strokes, card.par) : null))}
              sum={played.some(Boolean) ? String(strokes) : '·'}
            />
          </View>
        );
      })}
    </View>
  );
}

export interface HoleCardProps {
  round: Round;
  card: Card;
  pars: number[];
  insets: Insets;
  onNext: () => void;
}

/** What a hole came to, and the way on. */
export function HoleCard({ round, card, pars, insets, onNext }: HoleCardProps) {
  const sum = totals(round.cards);
  const last = round.cards.length >= round.setup.holes.length;
  const under = card.strokes < card.par && !card.pickedUp;
  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]} testID="hole-card">
      <Text style={styles.note}>{`HOLE ${card.hole + 1} · PAR ${card.par}`}</Text>
      <Text style={[styles.title, under && styles.titleGood, card.pickedUp && styles.titleBad]} testID="hole-score" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {card.pickedUp ? 'Picked up' : scoreName(card.strokes, card.par)}
      </Text>
      <Text style={styles.line}>
        {`${card.strokes} ${card.strokes === 1 ? 'stroke' : 'strokes'} · ${card.putts} ${card.putts === 1 ? 'putt' : 'putts'}`}
        {card.penalties > 0 ? ` · ${card.penalties} penalty ${card.penalties === 1 ? 'stroke' : 'strokes'}` : ''}
      </Text>
      <Text style={styles.round} testID="round-score">{`Round: ${toPar(sum.strokes, sum.par)} after ${sum.holes} ${sum.holes === 1 ? 'hole' : 'holes'}`}</Text>
      <Scorecard holes={round.setup.holes} pars={pars} cards={round.cards} />
      <Wide label={last ? 'Finish the round' : 'Next hole'} testID="next-hole" tone="go" onPress={onNext} />
    </View>
  );
}

export interface RoundCardProps {
  round: Round;
  holes: Holes;
  pars: number[];
  units: Units;
  best: boolean;
  insets: Insets;
  onAgain: () => void;
  onHome: () => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** A round is over: the score, how it was made, and the card. */
export function RoundCard({ round, holes, pars, units, best, insets, onAgain, onHome }: RoundCardProps) {
  const sum = totals(round.cards);
  const level = LEVELS.find((one) => one.id === round.setup.level)!;
  const weather = WEATHERS.find((one) => one.id === round.setup.weather)!;
  const kind = HOLES.find((one) => one.id === holes)!;
  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]} testID="round-card">
      <Text style={styles.note}>{`${kind.name.toUpperCase()} · ${level.name.toUpperCase()} · ${weather.name.toUpperCase()}`}</Text>
      <View style={styles.final}>
        <Text style={styles.finalStrokes} testID="final-strokes">
          {sum.strokes}
        </Text>
        <Text style={styles.finalPar} testID="final-par">
          {toPar(sum.strokes, sum.par)}
        </Text>
        {best ? (
          <View style={styles.best}>
            <Text style={styles.bestLabel}>NEW BEST</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.stats}>
        <Stat label="Fairways" value={sum.fairwayHoles > 0 ? `${sum.fairways}/${sum.fairwayHoles}` : '–'} />
        <Stat label="Greens" value={`${sum.greens}/${sum.holes}`} />
        <Stat label="Putts" value={String(sum.putts)} />
        <Stat label="Best drive" value={sum.longest > 0 ? far(sum.longest, units) : '–'} />
        <Stat label="Penalties" value={String(sum.penalties)} />
      </View>
      <Scorecard holes={round.setup.holes} pars={pars} cards={round.cards} />
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Wide label="Clubhouse" testID="home" onPress={onHome} />
        </View>
        <View style={styles.grow}>
          <Wide label="Play again" testID="again" tone="go" onPress={onAgain} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: PANEL, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: EDGE, paddingTop: 18, gap: 8 },
  note: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 1.6 },
  title: { color: PAPER, fontSize: 40, fontWeight: '900', marginTop: -4 },
  titleGood: { color: GOLD },
  titleBad: { color: FLAG },
  line: { color: PAPER, fontSize: 15, fontWeight: '600', marginTop: -4 },
  round: { color: MUTED, fontSize: 14, fontWeight: '600' },
  scorecard: { gap: 8, marginVertical: 6 },
  block: { borderRadius: 10, borderWidth: 1, borderColor: EDGE, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 24, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: EDGE },
  rowLabel: { width: 44, paddingLeft: 8, color: FAINT, fontSize: 10.5, fontWeight: '700' },
  rowLabelBold: { color: PAPER, fontWeight: '800' },
  rowBold: { color: PAPER, fontWeight: '800', fontSize: 13.5 },
  cell: { flex: 1, textAlign: 'center', color: MUTED, fontSize: 12, fontWeight: '600' },
  sum: { width: 34, textAlign: 'center', color: MUTED, fontSize: 12, fontWeight: '700', backgroundColor: 'rgba(247, 242, 227, 0.08)', alignSelf: 'stretch', textAlignVertical: 'center', paddingTop: 4 },
  final: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: -6 },
  finalStrokes: { color: PAPER, fontSize: 58, fontWeight: '900' },
  finalPar: { color: GOLD, fontSize: 28, fontWeight: '800' },
  best: { backgroundColor: GOLD, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4, alignSelf: 'center' },
  bestLabel: { color: INK, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -4 },
  stat: { flexGrow: 1, flexBasis: 60, alignItems: 'center', paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(247, 242, 227, 0.07)' },
  statValue: { color: PAPER, fontSize: 16, fontWeight: '800' },
  statLabel: { color: FAINT, fontSize: 9.5, fontWeight: '700', letterSpacing: 0.4, marginTop: 1 },
  buttons: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
});
