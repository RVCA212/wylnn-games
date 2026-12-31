/** The start: the name of the game, the card of the ride that is chosen, and the way to everything else. */
import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import fade from '../../assets/ui/fade.png';
import { moodOf } from '../render/moods';
import { RIDES, type Ride } from '../sim/goals';
import { ALL_DIAMONDS, diamondsOf, type Profile } from '../sim/profile';
import { BigButton, Diamond, Icon, RoundButton } from './parts';
import { COLORS, EVEN, LOUD, points } from './theme';

const SIGNS = [COLORS.blue, COLORS.red, COLORS.black] as const;

/** The sign of a ride, as it stands at the edge of a piste. */
export function RideSign({ ride, size }: { ride: Ride; size: number }) {
  return (
    <View style={[styles.sign, { width: size, height: size, borderRadius: size / 2, backgroundColor: SIGNS[ride.hard] }]}>
      <Text style={[LOUD, { fontSize: size * 0.5, lineHeight: size * 0.62 }]}>{ride.hard + 1}</Text>
    </View>
  );
}

/** The name of the game. */
function Name({ insets }: { insets: Insets }) {
  return (
    <View style={[styles.head, { top: insets.top + 6, left: insets.left + 18 }]} pointerEvents="none">
      <View style={styles.name}>
        <Icon name="peaks" size={42} color={COLORS.hot} />
        <Text style={[LOUD, styles.title]} accessibilityRole="header">
          ALPENSKI
        </Text>
      </View>
      <Text style={styles.motto}>Carve, slide, flip. One park, three skies.</Text>
    </View>
  );
}

/** How many diamonds the player has. */
function Purse({ profile }: { profile: Profile }) {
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

export type Sheet = 'gear' | 'settings';

export interface TitleProps {
  insets: Insets;
  profile: Profile;
  /** Changes when something in the profile does. */
  version: number;
  ride: Ride;
  /** False while the light of the ride is not there yet. */
  ready: boolean;
  onRide: (way: -1 | 1) => void;
  onStart: () => void;
  onSheet: (sheet: Sheet) => void;
  /** Tells how high the lower panel is, in points, for the camera behind it. */
  onCover: (high: number) => void;
}

export const Title = memo(function Title({ insets, profile, ride, ready, onRide, onStart, onSheet, onCover }: TitleProps) {
  const place = RIDES.indexOf(ride);
  const best = profile.bests[ride.id] ?? 0;
  const reached = profile.goals[ride.id] ?? 0;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Image source={fade} style={[styles.shadeTop, { height: insets.top + 150 }]} resizeMode="stretch" fadeDuration={0} />
      <Image source={fade} style={styles.shadeLow} resizeMode="stretch" fadeDuration={0} />
      <Name insets={insets} />

      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingLeft: insets.left + 14, paddingRight: insets.right + 14 }]} pointerEvents="box-none" onLayout={(event) => onCover(event.nativeEvent.layout.height)}>
        <View style={styles.tools} pointerEvents="box-none">
          <Purse profile={profile} />
          <View style={styles.toolRow}>
            <RoundButton icon="jacket" label="Outfit" testID="gear" onPress={() => onSheet('gear')} />
            <RoundButton icon="sliders" label="Settings" testID="settings" onPress={() => onSheet('settings')} />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <RoundButton icon="left" label="Ride before" testID="ride-before" size={44} style={styles.arrow} disabled={place === 0} onPress={() => onRide(-1)} />
            <View style={styles.cardName}>
              <View style={styles.rideName}>
                <RideSign ride={ride} size={26} />
                <Text style={[LOUD, styles.rideText]} numberOfLines={1} testID="ride-name">
                  {ride.name}
                </Text>
              </View>
              <Text style={styles.facts} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {`${moodOf(ride.id).name} · ${ride.grade}`}
              </Text>
            </View>
            <RoundButton icon="right" label="Next ride" testID="ride-next" size={44} style={styles.arrow} disabled={place === RIDES.length - 1} onPress={() => onRide(1)} />
          </View>
          <View style={styles.rule} />
          <View style={styles.goals}>
            {ride.goals.map((goal, i) => {
              const done = (reached & (1 << i)) !== 0;
              return (
                <View key={goal.text} style={styles.goal}>
                  <View style={styles.goalWish} accessible accessibilityLabel={`${goal.text}${done ? ', done' : ''}`}>
                    <Diamond look={done ? 'full' : 'open'} size={17} />
                    <Text style={[styles.goalText, done && styles.goalDone]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                      {goal.text}
                    </Text>
                  </View>
                  {/* The best score is beside the last goal. */}
                  {i === 2 && best > 0 ? (
                    <View style={styles.best} accessible accessibilityLabel={`Best score ${best}`}>
                      <Text style={styles.bestLabel}>BEST</Text>
                      <Text style={[LOUD, EVEN, styles.bestScore]}>{points(best)}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
        <BigButton label={ready ? 'DROP IN' : 'LOADING'} testID={ready ? 'start' : 'wait'} disabled={!ready} onPress={onStart} size={26} style={styles.start} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  sign: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: COLORS.white },
  purse: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingLeft: 11, paddingRight: 14, borderRadius: 12, backgroundColor: COLORS.ink },
  purseText: { fontSize: 19, lineHeight: 24 },
  purseAll: { color: COLORS.quiet, fontSize: 15 },
  shadeTop: { position: 'absolute', left: 0, right: 0, top: 0, width: '100%', tintColor: 'rgba(23, 29, 54, 0.5)', transform: [{ rotate: '180deg' }] },
  shadeLow: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 420, tintColor: 'rgba(23, 29, 54, 0.62)' },
  head: { position: 'absolute' },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 35, lineHeight: 42, letterSpacing: -0.5, textShadowColor: 'rgba(23, 29, 54, 0.45)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  motto: { marginTop: 1, marginLeft: 2, color: COLORS.white, fontSize: 15, lineHeight: 20, fontWeight: '600', textShadowColor: 'rgba(23, 29, 54, 0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 520, marginHorizontal: 'auto' },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toolRow: { flexDirection: 'row', gap: 10 },
  card: { borderRadius: 20, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: COLORS.panel },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  arrow: { backgroundColor: COLORS.inkSoft, borderWidth: 0 },
  cardName: { flex: 1, alignItems: 'center', gap: 2 },
  rideName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rideText: { fontSize: 24, lineHeight: 30, flexShrink: 1 },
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
  start: { flexGrow: 0, flexBasis: 'auto', alignSelf: 'stretch' },
});
