/** The menu, before the first ride and whenever it is paused. */
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import crab from '../../assets/ui/crab.png';
import { LIGHTS, VIEWS, type Profile } from '../profile';
import type { ViewName } from '../render/camera';
import { OUTFITS } from '../render/outfits';
import type { MoodId } from '../render/stage';
import { SPOTS } from '../ride/run';
import { BigButton, Chip, Heading, Row, Switch, Words } from './parts';
import { BLACK, COLORS, points } from './theme';

export type Tab = 'ride' | 'outfit' | 'settings' | 'help';
const TABS: readonly { id: Tab; name: string }[] = [
  { id: 'ride', name: 'Ride' },
  { id: 'outfit', name: 'Outfit' },
  { id: 'settings', name: 'Settings' },
  { id: 'help', name: 'How to' },
];

const HOW: readonly (readonly [string, string])[] = [
  ['Turn', 'Left thumb to the side. Forward and back moves your weight to the tips or the tails.'],
  ['Spin', 'Hold the right thumb to one side to wind up. At the lip, flick it to the other side.'],
  ['Flip', 'The same up and down: hold it down and flick it up for a frontflip, the other way round for a backflip. Slanted gives a cork.'],
  ['Pop', 'Hold POP to crouch and let go at the lip to jump higher.'],
  ['Grab', 'Hold a mitten in the air. Where your right thumb is decides which grab it is, and the left thumb tweaks it.'],
  ['Rails', 'Ride straight up the ramp. Flick on the way up to land sideways, and once more to come off.'],
  ['Turn slower or faster', 'In the air, left thumb up and right thumb down stretches you out. The other way round tucks you in.'],
];

export interface MenuProps {
  insets: Insets;
  wide: number;
  profile: Profile;
  /** Goes up when the profile has changed. */
  version: number;
  /** A ride is waiting under the menu. */
  started: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onRide: () => void;
  onSpot: (name: string) => void;
  onLight: (id: MoodId) => void;
  onView: (id: ViewName) => void;
  onOutfit: (id: string) => void;
  onSwitch: (which: 'sound' | 'inverted') => void;
  onLessons: () => void;
}

export function Menu({ insets, wide, profile, started, tab, onTab, onRide, onSpot, onLight, onView, onOutfit, onSwitch, onLessons }: MenuProps) {
  return (
    <View style={[styles.panel, { width: wide, paddingLeft: insets.left }]} testID="menu">
      <View style={[styles.tabs, { paddingTop: insets.top }]}>
        <Image source={crab} style={styles.crab} resizeMode="contain" fadeDuration={0} accessibilityLabel="Crab Park" />
        {TABS.map(({ id, name }) => (
          <Pressable key={id} testID={`tab-${id}`} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => onTab(id)} style={[styles.tab, tab === id && styles.tabOn]}>
            <Text style={[styles.tabText, tab === id && styles.tabTextOn]}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView key={tab} style={styles.scroll} contentContainerStyle={[styles.inside, { paddingBottom: insets.bottom + 24 }]}>
        {tab === 'ride' ? (
          <>
            <View style={styles.first}>
              <BigButton label={started ? 'Resume' : 'Ride'} icon="play" testID="ride" onPress={onRide} />
              {profile.best > 0 ? (
                <View style={styles.best}>
                  <Text style={[BLACK, styles.bestPoints]}>{points(profile.best)}</Text>
                  <Text style={styles.bestName} numberOfLines={2}>{`Best trick: ${profile.bestName}`}</Text>
                </View>
              ) : null}
            </View>
            <Heading>{started ? 'Start again from' : 'Start from'}</Heading>
            <Row>
              {SPOTS.map(({ navn }) => (
                <Chip key={navn} label={navn} testID={`spot-${navn}`} on={profile.spot === navn} onPress={() => onSpot(navn)} />
              ))}
            </Row>
            <Heading>Light</Heading>
            <Row>
              {LIGHTS.map(({ id, name }) => (
                <Chip key={id} label={name} testID={`light-${id}`} on={profile.mood === id} onPress={() => onLight(id)} />
              ))}
            </Row>
            <Heading>Camera</Heading>
            <Row>
              {VIEWS.map(({ id, name }) => (
                <Chip key={id} label={name} testID={`view-${id}`} on={profile.view === id} onPress={() => onView(id)} />
              ))}
            </Row>
          </>
        ) : null}
        {tab === 'outfit' ? (
          <View style={styles.outfits}>
            {OUTFITS.map((outfit) => {
              const on = outfit.id === profile.outfit;
              return (
                <Pressable key={outfit.id} testID={`outfit-${outfit.id}`} accessibilityRole="button" accessibilityLabel={outfit.name} accessibilityState={{ selected: on }} onPress={() => onOutfit(outfit.id)} style={[styles.outfit, on && styles.outfitOn]}>
                  <View style={styles.colors}>
                    {[outfit.hat, outfit.hoodie, outfit.pants, outfit.fade].map((color, i) => (
                      <View key={i} style={[styles.color, { backgroundColor: color }]} />
                    ))}
                  </View>
                  <Text style={[styles.outfitName, on && styles.tabTextOn]}>{outfit.name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {tab === 'settings' ? (
          <>
            <Switch label="Sound" testID="sound" on={profile.sound} onPress={() => onSwitch('sound')} />
            <Switch label="Swap up and down for the right thumb" testID="inverted" on={profile.inverted} onPress={() => onSwitch('inverted')} />
            <Row>
              <Chip label="Show the first steps again" testID="lessons" onPress={onLessons} />
            </Row>
          </>
        ) : null}
        {tab === 'help' ? (
          <>
            {HOW.map(([name, text]) => (
              <View key={name} style={styles.how}>
                <Text style={styles.howName}>{name}</Text>
                <Words>{text}</Words>
              </View>
            ))}
            <Heading>About</Heading>
            <Words>There are no trick buttons. Your skier is a simulated body, and every trick is what your thumbs make it do. This is Crab Park by Max Lindberg and contributors, rebuilt for Wylnn. It is free software under the GNU GPL, version 3 or later. The original and its source: github.com/Max-lindberg/skispil</Words>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: COLORS.panel },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 14, minHeight: 58 },
  crab: { width: 42, height: 38, marginRight: 8 },
  tab: { height: 44, paddingHorizontal: 13, borderRadius: 8, justifyContent: 'center' },
  tabOn: { backgroundColor: COLORS.paper },
  tabText: { color: COLORS.paper, fontSize: 15, fontWeight: '700' },
  tabTextOn: { color: COLORS.ink },
  scroll: { flex: 1 },
  inside: { paddingHorizontal: 18, paddingTop: 12 },
  first: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  best: { flexShrink: 1 },
  bestPoints: { fontSize: 21, lineHeight: 25 },
  bestName: { color: COLORS.dim, fontSize: 13, lineHeight: 17 },
  outfits: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outfit: { width: '48%', padding: 11, gap: 8, borderRadius: 9, backgroundColor: COLORS.ink3 },
  outfitOn: { backgroundColor: COLORS.paper },
  outfitName: { color: COLORS.paper, fontSize: 15, fontWeight: '700' },
  colors: { flexDirection: 'row', height: 26, borderRadius: 5, overflow: 'hidden' },
  color: { flex: 1 },
  how: { marginBottom: 12 },
  howName: { color: COLORS.paper, fontSize: 16, fontWeight: '800', marginBottom: 2 },
});
