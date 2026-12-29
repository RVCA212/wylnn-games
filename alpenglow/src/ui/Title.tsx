/** The start: the name of the game, the card of the run that is chosen, and the way to everything else. */
import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import fade from '../../assets/ui/fade.png';
import { goalsOf } from '../sim/goals';
import { diamondsOf, type Profile } from '../sim/profile';
import { RUNS, type Grade, type RunPlan } from '../world/runs';
import { BigButton, Diamond, Icon, RoundButton } from './parts';
import { COLORS, EVEN, LOUD, points } from './theme';

const GRADES: Record<Grade, { color: string; name: string }> = {
  blue: { color: COLORS.blue, name: 'Easy' },
  red: { color: COLORS.red, name: 'Medium' },
  black: { color: COLORS.black, name: 'Hard' },
};
const HOURS: Record<string, string> = { morning: 'Morning', golden: 'Afternoon', alpenglow: 'Sunset' };
/** All diamonds that there are. */
export const ALL_DIAMONDS = RUNS.length * 3;

/** The sign of a run, as it stands at the edge of the piste. */
export function RunSign({ run, size = 30 }: { run: RunPlan; size?: number }) {
  return (
    <View style={[styles.sign, { width: size, height: size, borderRadius: size / 2, backgroundColor: GRADES[run.grade].color }]}>
      <Text style={[LOUD, { fontSize: size * 0.5, lineHeight: size * 0.62 }]}>{RUNS.indexOf(run) + 1}</Text>
    </View>
  );
}

/** The time of the day on a run, how long it is, and how hard. */
export const factsOf = (run: RunPlan): string => `${HOURS[run.mood] ?? ''} · ${points(run.long)} m · ${GRADES[run.grade].name}`;

/** The name of the game. It stands at the same place while the game loads. */
export function Name({ insets }: { insets: Insets }) {
  return (
    <View style={[styles.head, { top: insets.top + 6, left: insets.left + 18 }]} pointerEvents="none">
      <View style={styles.name}>
        <Icon name="peaks" size={40} color={COLORS.yellow} />
        <Text style={[LOUD, styles.title]} accessibilityRole="header">
          ALPENGLOW
        </Text>
      </View>
      <Text style={styles.motto}>Carve, fly, flip. One day in the Alps.</Text>
    </View>
  );
}

/** How many diamonds the player has. */
export function Purse({ profile }: { profile: Profile }) {
  const has = diamondsOf(profile);
  return (
    <View style={styles.purse} accessible accessibilityLabel={`${has} of ${ALL_DIAMONDS} diamonds`}>
      <Diamond look="full" size={17} />
      <Text style={[LOUD, EVEN, styles.purseText]}>
        {has}
        <Text style={styles.purseAll}>{` / ${ALL_DIAMONDS}`}</Text>
      </Text>
    </View>
  );
}

export type Sheet = 'gear' | 'settings' | 'ranks';

export interface TitleProps {
  insets: Insets;
  profile: Profile;
  /** Changes when something in the profile does. */
  version: number;
  run: RunPlan;
  /** False while the world of the run is not there yet. */
  ready: boolean;
  onRun: (way: -1 | 1) => void;
  onStart: () => void;
  onSheet: (sheet: Sheet) => void;
  /** Tells how high the lower panel is, in points, for the camera behind it. */
  onCover: (high: number) => void;
}

export const Title = memo(function Title({ insets, profile, run, ready, onRun, onStart, onSheet, onCover }: TitleProps) {
  const place = RUNS.indexOf(run);
  const has = diamondsOf(profile);
  const open = run.opens <= has;
  const best = profile.best[run.id] ?? 0;
  const reached = profile.goals[run.id] ?? 0;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Image source={fade} style={[styles.shadeTop, { height: insets.top + 150 }]} resizeMode="stretch" fadeDuration={0} />
      <Image source={fade} style={styles.shadeLow} resizeMode="stretch" fadeDuration={0} />
      <Name insets={insets} />

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingLeft: insets.left + 14, paddingRight: insets.right + 14 }]} pointerEvents="box-none" onLayout={(event) => onCover(event.nativeEvent.layout.height)}>
        <View style={styles.tools} pointerEvents="box-none">
          <Purse profile={profile} />
          <View style={styles.toolRow}>
            <RoundButton icon="jacket" label="Gear" testID="gear" onPress={() => onSheet('gear')} />
            <RoundButton icon="ranks" label="Best riders" testID="ranks" onPress={() => onSheet('ranks')} />
            <RoundButton icon="sliders" label="Settings" testID="settings" onPress={() => onSheet('settings')} />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <RoundButton icon="left" label="Run before" testID="run-before" size={44} style={styles.arrow} disabled={place === 0} onPress={() => onRun(-1)} />
            <View style={styles.cardName}>
              <View style={styles.runName}>
                <RunSign run={run} size={26} />
                <Text style={[LOUD, styles.runText]} numberOfLines={1} testID="run-name">
                  {run.name}
                </Text>
              </View>
              <Text style={styles.facts} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {factsOf(run)}
              </Text>
            </View>
            <RoundButton icon="right" label="Next run" testID="run-next" size={44} style={styles.arrow} disabled={place === RUNS.length - 1} onPress={() => onRun(1)} />
          </View>
          <View style={styles.rule} />
          {open ? (
            <View style={styles.goals}>
              {goalsOf(run).map((goal, i, all) => {
                const done = (reached & (1 << i)) !== 0;
                return (
                  <View key={goal.id} style={styles.goal}>
                    <View style={styles.goalWish} accessible accessibilityLabel={`${goal.text}${done ? ', done' : ''}`}>
                      <Diamond look={done ? 'full' : 'open'} size={17} />
                      <Text style={[styles.goalText, done && styles.goalDone]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                        {goal.text}
                      </Text>
                    </View>
                    {/* The last goal is the one for the score. */}
                    {i === all.length - 1 && best > 0 ? (
                      <View style={styles.best} accessible accessibilityLabel={`Best score ${best}`}>
                        <Text style={styles.bestLabel}>BEST</Text>
                        <Text style={[LOUD, EVEN, styles.bestScore]}>{points(best)}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.locked}>
              <Icon name="lock" size={34} color={COLORS.quiet} />
              <View style={styles.lockedTexts}>
                <Text style={styles.lockedText}>{run.about}</Text>
                <Text style={[styles.lockedText, styles.goalDone]}>{`Get ${run.opens - has} more ${run.opens - has === 1 ? 'diamond' : 'diamonds'} to open it. Every goal gives you one.`}</Text>
              </View>
            </View>
          )}
        </View>
        <BigButton label={!open ? 'LOCKED' : ready ? 'DROP IN' : 'LOADING'} testID={open && ready ? 'start' : 'wait'} disabled={!open || !ready} onPress={onStart} size={26} style={styles.start} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  sign: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: COLORS.white },
  purse: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingLeft: 11, paddingRight: 14, borderRadius: 12, backgroundColor: COLORS.navy },
  purseText: { fontSize: 19, lineHeight: 24 },
  purseAll: { color: COLORS.quiet, fontSize: 15 },
  shadeTop: { position: 'absolute', left: 0, right: 0, top: 0, width: '100%', tintColor: 'rgba(16, 32, 72, 0.5)', transform: [{ rotate: '180deg' }] },
  shadeLow: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 420, tintColor: 'rgba(16, 26, 58, 0.62)' },
  head: { position: 'absolute' },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 35, lineHeight: 42, letterSpacing: -0.5, textShadowColor: 'rgba(12, 22, 54, 0.45)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  motto: { marginTop: 1, marginLeft: 2, color: COLORS.white, fontSize: 15, lineHeight: 20, fontWeight: '600', textShadowColor: 'rgba(12, 22, 54, 0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 520, marginHorizontal: 'auto' },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toolRow: { flexDirection: 'row', gap: 10 },
  card: { borderRadius: 20, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: COLORS.panel },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  arrow: { backgroundColor: COLORS.navySoft, borderWidth: 0 },
  cardName: { flex: 1, alignItems: 'center', gap: 2 },
  runName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  runText: { fontSize: 24, lineHeight: 30, flexShrink: 1 },
  facts: { color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  rule: { height: 1, marginVertical: 10, backgroundColor: COLORS.line },
  goals: { gap: 7, paddingHorizontal: 8, minHeight: 78 },
  goal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, height: 21 },
  goalWish: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalText: { flexShrink: 1, color: COLORS.white, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  goalDone: { color: COLORS.quiet },
  best: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  bestLabel: { color: COLORS.quiet, fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 0.8 },
  bestScore: { fontSize: 21, lineHeight: 26 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 78, paddingHorizontal: 10 },
  lockedTexts: { flex: 1, gap: 2 },
  lockedText: { color: COLORS.white, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  start: { flexGrow: 0, flexBasis: 'auto', alignSelf: 'stretch' },
});
