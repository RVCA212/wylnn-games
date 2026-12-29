/** Picking the golfer's clothes. The golfer stands above this panel and wears each choice at once. */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptics, type Insets } from '@wylnn/sdk';
import { DYES, HATS, LEGS, TOPS, type DyeId, type Outfit } from '../golfer/outfit';
import type { Fitting } from '../sim/camera';
import { Choice, Tap, Wide } from './Buttons';
import { EDGE, FAINT, GOLD, MUTED, PAPER, SOLID } from './theme';

const PARTS: ReadonlyArray<{ id: Fitting; name: string }> = [
  { id: 'hat', name: 'Hat' },
  { id: 'top', name: 'Shirt' },
  { id: 'legs', name: 'Trousers' },
  { id: 'shoes', name: 'Shoes' },
];

/** Which part of the outfit holds the colour of each. */
const DYE_OF = { hat: 'hatDye', top: 'topDye', legs: 'legsDye', shoes: 'shoesDye' } as const satisfies Record<Fitting, keyof Outfit>;

function Swatches({ value, onChange }: { value: DyeId; onChange: (id: DyeId) => void }) {
  return (
    <View style={styles.swatches}>
      {DYES.map(({ id, name, color }) => (
        <Tap key={id} label={name} testID={`dye-${id}`} selected={id === value} onPress={() => onChange(id)} style={[styles.frame, id === value && styles.chosen]}>
          <View style={[styles.swatch, { backgroundColor: color }]} />
        </Tap>
      ))}
    </View>
  );
}

export interface WardrobeProps {
  insets: Insets;
  outfit: Outfit;
  onWear: (change: Partial<Outfit>) => void;
  /** The player looks at another part of the outfit. */
  onPart: (part: Fitting) => void;
  /** How much of the screen the panel covers from below, in points. */
  onHigh: (high: number) => void;
  onDone: () => void;
}

export function Wardrobe({ insets, outfit, onWear, onPart, onHigh, onDone }: WardrobeProps) {
  const [part, setPart] = useState<Fitting>('hat');
  const bare = part === 'hat' && outfit.hat === 'none';
  return (
    <View style={[StyleSheet.absoluteFill, styles.page]} pointerEvents="box-none">
      <Text style={styles.hint} pointerEvents="none">
        Drag to turn
      </Text>
      <View style={[styles.panel, { paddingBottom: insets.bottom + 14 }]} testID="wardrobe" onLayout={(event) => onHigh(event.nativeEvent.layout.height)}>
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.body, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]} showsVerticalScrollIndicator={false}>
          <Choice
            options={PARTS}
            value={part}
            onChange={(next) => {
              haptics.selection();
              setPart(next);
              onPart(next);
            }}
            testID="part"
          />
          <View style={styles.choices}>
            {part === 'hat' ? <Choice options={HATS} value={outfit.hat} onChange={(hat) => onWear({ hat })} testID="hat" columns={3} /> : null}
            {part === 'top' ? <Choice options={TOPS} value={outfit.top} onChange={(top) => onWear({ top })} testID="top" columns={2} /> : null}
            {part === 'legs' ? <Choice options={LEGS} value={outfit.legs} onChange={(legs) => onWear({ legs })} testID="legs" /> : null}
            {bare ? <Text style={styles.words}>Only the wind in your hair.</Text> : <Swatches value={outfit[DYE_OF[part]]} onChange={(dye) => onWear({ [DYE_OF[part]]: dye })} />}
          </View>
        </ScrollView>
        <View style={[styles.footer, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
          <Wide label="Done" testID="wardrobe-done" tone="go" onPress={onDone} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { justifyContent: 'flex-end' },
  hint: { color: PAPER, fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 8, textShadowColor: 'rgba(5, 25, 18, 0.8)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  panel: { maxHeight: '60%', backgroundColor: SOLID, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: EDGE, paddingTop: 16 },
  scroll: { flexGrow: 0 },
  body: { gap: 14, paddingBottom: 4 },
  /** As high as the hats need, so that the panel stays where it is. */
  choices: { gap: 12, minHeight: 196 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  frame: { flexBasis: '17%', flexGrow: 1, height: 46, borderRadius: 14, borderWidth: 2, borderColor: 'transparent', padding: 3 },
  chosen: { borderColor: GOLD },
  swatch: { flex: 1, borderRadius: 9, borderWidth: 1, borderColor: FAINT },
  words: { color: MUTED, fontSize: 14, lineHeight: 20 },
  footer: { paddingTop: 10 },
});
