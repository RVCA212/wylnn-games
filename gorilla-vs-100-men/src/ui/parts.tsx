/** The small parts that all panels are made of. */
import { memo, type ReactNode } from 'react';
import { Image, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import letters from '../../assets/ui/letters.png';
import { lay, wideOf } from './lay';
import { LETTERS, SHEET, type Face } from './letters';
import { COLORS } from './theme';

/** For names and whole sentences: the narrow font that the phone has. */
export const NARROW = Platform.OS === 'ios' ? { fontFamily: 'AvenirNextCondensed-DemiBold' } : ({ fontFamily: 'sans-serif-condensed', fontWeight: '700' } as const);

interface WordProps {
  /** Letters, digits and signs, but none with an accent. The heavy face has only capitals. */
  text: string;
  /** How high the capitals are, in points. */
  size: number;
  color?: string;
  face?: Face;
  /** For numbers: all digits are equally wide. */
  even?: boolean;
  /** The room there is: a longer word gets smaller letters. */
  fit?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A word in the letters of the game. Each letter is a piece of one picture. */
export const Word = memo(function Word({ text, size: wish, color = COLORS.cream, face = 'plain', even = false, fit, style, testID }: WordProps) {
  const size = fit === undefined ? wish : Math.min(wish, (wish * fit) / wideOf(text, wish, face, even));
  const { cap: high, over, line } = LETTERS[face];
  const k = size / high;
  const pieces: ReactNode[] = [];
  const wide = lay(text, face, even, ([x, y, cell, before], at) => {
    pieces.push(
      <View key={pieces.length} style={[styles.letter, { left: (at - before) * k, top: -over * k, width: cell * k, height: line * k }]}>
        <Image source={letters} style={{ position: 'absolute', left: -x * k, top: -y * k, width: SHEET.wide * k, height: SHEET.high * k, tintColor: color }} resizeMode="stretch" fadeDuration={0} />
      </View>,
    );
  });
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={text} testID={testID} style={[{ width: wide * k, height: size }, style]}>
      {pieces}
    </View>
  );
});

interface ButtonProps {
  label: string;
  testID?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/** A button with slanted ends. `loud` is the one that most players want. */
export function BigButton({ label, testID, onPress, loud = false, style, size = loud ? 22 : 14, height = loud ? 58 : 46, wide }: ButtonProps & { loud?: boolean; size?: number; height?: number; wide?: number }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({ pressed }) => [{ height, minWidth: wide }, style, pressed && styles.pressed]}>
      <View style={[styles.plate, loud ? styles.loud : styles.soft]} />
      <View style={styles.middle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Word text={loud ? label.toUpperCase() : label} size={size} face={loud ? 'heavy' : 'plain'} color={loud ? COLORS.ink : COLORS.cream} />
      </View>
    </Pressable>
  );
}

/** A thin line of gold, as over and under the big words at the end. */
export function Rule({ wide, style }: { wide: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: wide, height: 2, backgroundColor: COLORS.amber, opacity: 0.85 }, style]} />;
}

const styles = StyleSheet.create({
  letter: { position: 'absolute', overflow: 'hidden' },
  plate: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transform: [{ skewX: '-11deg' }], borderRadius: 4 },
  loud: { backgroundColor: COLORS.orange, borderBottomWidth: 4, borderBottomColor: '#c45a18', borderTopWidth: 1, borderTopColor: '#ffd9a0' },
  soft: { backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
});
