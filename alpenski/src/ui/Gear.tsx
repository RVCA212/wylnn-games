/** What the skier wears. They stand over the panel and turn round in it. */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { OUTFITS } from '../render/outfits';
import type { Profile } from '../sim/profile';
import { Panel } from './Panel';
import { COLORS } from './theme';

export function Gear({ insets, profile, onWear, onClose, onCover }: { insets: Insets; profile: Profile; onWear: (id: string) => void; onClose: () => void; onCover: (high: number) => void }) {
  return (
    <Panel title="Outfit" insets={insets} onClose={onClose} onCover={onCover} testID="gear-panel">
      <View style={styles.grid}>
        {OUTFITS.map(({ id, name, hoodie, print, pants, ski, fade }) => {
          const on = id === profile.outfit;
          return (
            <Pressable key={id} testID={`outfit-${id}`} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: on }} onPress={() => onWear(id)} style={({ pressed }) => [styles.tile, on && styles.on, pressed && styles.pressed]}>
              {/* The hoodie with its print, the pants, and the ski below. */}
              <View style={styles.cloth}>
                <View style={[styles.hoodie, { backgroundColor: hoodie }]}>
                  <View style={[styles.print, { backgroundColor: print }]} />
                </View>
                <View style={[styles.pants, { backgroundColor: pants }]} />
                <View style={[styles.ski, { backgroundColor: ski }]}>
                  <View style={[styles.tip, { backgroundColor: fade }]} />
                </View>
              </View>
              <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  tile: { flexGrow: 1, flexBasis: '30%', padding: 7, gap: 6, borderRadius: 14, borderWidth: 2, borderColor: 'transparent', backgroundColor: COLORS.inkSoft },
  on: { borderColor: COLORS.hot },
  pressed: { opacity: 0.72 },
  cloth: { height: 58, borderRadius: 8, overflow: 'hidden' },
  hoodie: { flex: 3, alignItems: 'center', justifyContent: 'center' },
  print: { width: 20, height: 6, borderRadius: 3 },
  pants: { flex: 2 },
  ski: { height: 9, alignItems: 'flex-end' },
  tip: { width: '30%', height: 9 },
  name: { color: COLORS.white, fontSize: 14, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
});
