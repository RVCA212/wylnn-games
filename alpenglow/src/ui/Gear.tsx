/** What the rider wears and rides. Diamonds open more of it. */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { BOARDS, JACKETS } from '../sim/outfits';
import { diamondsOf, type Profile } from '../sim/profile';
import { Diamond, Heading, Icon } from './parts';
import { Panel } from './Panel';
import { Purse } from './Title';
import { COLORS } from './theme';

export interface GearProps {
  insets: Insets;
  profile: Profile;
  onWear: (kind: 'jacket' | 'board', id: string) => void;
  onStance: (stance: 1 | -1) => void;
  onClose: () => void;
  onCover: (high: number) => void;
}

function Item({ name, chosen, need, colors, wide, onPress }: { name: string; chosen: boolean; /** Diamonds that are still missing. */ need: number; colors: readonly [string, string]; wide: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={need > 0}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen, disabled: need > 0 }}
      accessibilityLabel={need > 0 ? `${name}, opens with ${need} more diamonds` : name}
      testID={`wear-${name}`}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <View style={[styles.frame, chosen && styles.chosen]}>
        <View style={[styles.swatch, wide && styles.board, need > 0 && styles.shut]}>
          <View style={[styles.half, { backgroundColor: colors[0] }]} />
          <View style={[styles.half, { backgroundColor: colors[1] }]} />
        </View>
        {need > 0 ? (
          <View style={styles.lock}>
            <Icon name="lock" size={22} />
          </View>
        ) : null}
      </View>
      {need > 0 ? (
        <View style={styles.need}>
          <Diamond look="full" size={12} />
          <Text style={styles.needText}>{`${need} more`}</Text>
        </View>
      ) : (
        <Text style={[styles.name, chosen && styles.nameChosen]} numberOfLines={1}>
          {name}
        </Text>
      )}
    </Pressable>
  );
}

export function Gear({ insets, profile, onWear, onStance, onClose, onCover }: GearProps) {
  const has = diamondsOf(profile);
  const [stances] = useState([{ stance: 1, name: 'Left foot first' }, { stance: -1, name: 'Right foot first' }] as const);
  return (
    <Panel title="Gear" insets={insets} onClose={onClose} onCover={onCover} testID="gear-panel">
      <View style={styles.purse}>
        <Purse profile={profile} />
        <Text style={styles.note}>Reach goals to get more.</Text>
      </View>
      <View>
        <Heading>Jacket</Heading>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.list} contentContainerStyle={styles.items}>
          {JACKETS.map(({ id, name, opens, clothes }) => (
            <Item key={id} name={name} chosen={profile.jacket === id} need={Math.max(0, opens - has)} colors={[clothes.yoke, clothes.jacket]} wide={false} onPress={() => onWear('jacket', id)} />
          ))}
        </ScrollView>
      </View>
      <View>
        <Heading>Board</Heading>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.list} contentContainerStyle={styles.items}>
          {BOARDS.map(({ id, name, opens, colors }) => (
            <Item key={id} name={name} chosen={profile.board === id} need={Math.max(0, opens - has)} colors={colors} wide onPress={() => onWear('board', id)} />
          ))}
        </ScrollView>
      </View>
      <View style={styles.stances}>
        {stances.map(({ stance, name }) => (
          <Pressable
            key={stance}
            onPress={() => onStance(stance)}
            accessibilityRole="button"
            accessibilityState={{ selected: profile.stance === stance }}
            style={({ pressed }) => [styles.stance, profile.stance === stance && styles.stanceChosen, pressed && styles.pressed]}
          >
            <Text style={[styles.stanceText, profile.stance === stance && styles.stanceTextChosen]}>{name}</Text>
          </Pressable>
        ))}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  purse: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { flex: 1, color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  list: { marginTop: 8, marginHorizontal: -18 },
  items: { gap: 8, paddingHorizontal: 18 },
  item: { width: 78, alignItems: 'center', gap: 5 },
  frame: { padding: 3, borderRadius: 34, borderWidth: 3, borderColor: 'transparent' },
  chosen: { borderColor: COLORS.yellow },
  swatch: { width: 54, height: 54, borderRadius: 27, overflow: 'hidden' },
  board: { width: 32, height: 54, borderRadius: 16, marginHorizontal: 11 },
  shut: { opacity: 0.34 },
  half: { flex: 1 },
  lock: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  name: { color: COLORS.quiet, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  nameChosen: { color: COLORS.white, fontWeight: '800' },
  need: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  needText: { color: COLORS.quiet, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  stances: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 15, backgroundColor: COLORS.navySoft },
  stance: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  stanceChosen: { backgroundColor: COLORS.white },
  stanceText: { color: COLORS.white, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  stanceTextChosen: { color: COLORS.navy },
  pressed: { opacity: 0.7 },
});
