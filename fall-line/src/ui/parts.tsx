/** The small parts that all panels are made of. */
import { memo, useRef, useState, type ReactNode } from 'react';
import { Image, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import again from '../../assets/ui/again.png';
import bronze from '../../assets/ui/bronze.png';
import cap from '../../assets/ui/cap.png';
import close from '../../assets/ui/close.png';
import crystal from '../../assets/ui/crystal.png';
import gold from '../../assets/ui/gold.png';
import letters from '../../assets/ui/letters.png';
import pause from '../../assets/ui/pause.png';
import silver from '../../assets/ui/silver.png';
import { MEDALS } from '../sim/profile';
import { lay, wideOf } from './lay';
import { LETTERS, SHEET, type Face } from './letters';
import { COLORS } from './theme';

/** For names and whole sentences: the narrow font that the phone has. */
export const NARROW = Platform.OS === 'ios' ? { fontFamily: 'AvenirNextCondensed-DemiBold' } : ({ fontFamily: 'sans-serif-condensed', fontWeight: '700' } as const);

const ICONS = { again, close, pause };
export type IconName = keyof typeof ICONS;

const MEDAL_PICTURES = [bronze, silver, gold, crystal] as const;

/** A medal from 1, bronze, to 4, crystal. One that is not won yet is only a shade. */
export function Medal({ medal, size, won = true }: { medal: number; size: number; won?: boolean }) {
  return <Image source={MEDAL_PICTURES[medal - 1]!} style={[{ width: size, height: size }, !won && styles.shade]} resizeMode="contain" fadeDuration={0} accessibilityLabel={`${MEDALS[medal - 1]} medal`} />;
}

interface WordProps {
  /** Letters, digits and signs, but none with an accent. */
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
export const Word = memo(function Word({ text, size: wish, color = COLORS.white, face = 'plain', even = false, fit, style, testID }: WordProps) {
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

/** A plate with slanted ends. */
export function Plate({ color, height, children, style, pad = 8 }: { color: string; height: number; children?: ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  const end = { width: Math.round(height * SHEET.lean), height, tintColor: color };
  // One point over the ends, so that there is never a gap between the pieces. Through glass one would see that.
  const over = color === COLORS.ink ? -1 : 0;
  return (
    <View style={[styles.plate, { height }, style]}>
      <Image source={cap} style={end} resizeMode="stretch" fadeDuration={0} />
      <View style={[styles.plateMiddle, { backgroundColor: color, paddingHorizontal: pad, marginHorizontal: over }]}>{children}</View>
      <Image source={cap} style={[end, styles.turned]} resizeMode="stretch" fadeDuration={0} />
    </View>
  );
}

interface ButtonProps {
  label: string;
  testID?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/** A button of a panel. `loud` is the one that most players want. */
export function BigButton({ label, testID, onPress, loud = true, style, size = 15, height = 52 }: ButtonProps & { loud?: boolean; size?: number; height?: number }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [style, pressed && styles.pressed]}>
      <Plate color={loud ? COLORS.ink : COLORS.soft} height={height} style={styles.stretch}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Word text={label} size={size} face={loud ? 'heavy' : 'plain'} color={loud ? COLORS.white : COLORS.ink} />
        </View>
      </Plate>
    </Pressable>
  );
}

/** A line of a menu. The one that most players want stands on a plate. */
export function Choice({ label, testID, onPress, loud = false }: ButtonProps & { loud?: boolean }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.choice, pressed && styles.pressed]}>
      <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {loud ? (
          <Plate color={COLORS.ink} height={48} pad={9}>
            <Word text={label} size={20} face="heavy" />
          </Plate>
        ) : (
          <Word text={label} size={18} face="heavy" color={COLORS.ink} style={styles.quiet} />
        )}
      </View>
    </Pressable>
  );
}

/** A finger that moves this far on a button has gone somewhere else, in points. */
const TAP_SLOP = 28;
const ACTIVATE = [{ name: 'activate' as const }];

/**
 * A round button over the ride. It listens to the touches on it directly, and not as a `Pressable`: the picture
 * under it holds the thumbs that steer, and while it does, React Native gives no other view a press.
 */
export function RideButton({ label, testID, onPress, icon, size = 46, style }: ButtonProps & { icon: IconName; size?: number }) {
  const [pressed, setPressed] = useState(false);
  const from = useRef<{ x: number; y: number } | null>(null);
  const begin = (event: GestureResponderEvent) => {
    const finger = event.nativeEvent.changedTouches[0];
    from.current = finger ? { x: finger.pageX, y: finger.pageY } : null;
    setPressed(true);
  };
  const end = (event: GestureResponderEvent) => {
    const finger = event.nativeEvent.changedTouches[0];
    const start = from.current;
    from.current = null;
    setPressed(false);
    if (start && finger && Math.hypot(finger.pageX - start.x, finger.pageY - start.y) < TAP_SLOP) onPress();
  };
  const cancel = () => {
    from.current = null;
    setPressed(false);
  };
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={ACTIVATE}
      onAccessibilityAction={onPress}
      hitSlop={6}
      onTouchStart={begin}
      onTouchEnd={end}
      onTouchCancel={cancel}
      style={[styles.round, styles.glass, { width: size, height: size, borderRadius: size / 2 }, style, pressed && styles.pressed]}
    >
      <Image source={ICONS[icon]} style={{ width: size * 0.54, height: size * 0.54, tintColor: COLORS.white }} resizeMode="contain" fadeDuration={0} />
    </View>
  );
}

const styles = StyleSheet.create({
  shade: { opacity: 0.22 },
  letter: { position: 'absolute', overflow: 'hidden' },
  plate: { flexDirection: 'row', alignItems: 'stretch' },
  plateMiddle: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  turned: { transform: [{ rotate: '180deg' }] },
  stretch: { alignSelf: 'stretch' },
  choice: { height: 50, justifyContent: 'center' },
  row: { flexDirection: 'row' },
  // Under the word on the plate, which has a slanted end and some room before it.
  quiet: { marginLeft: 18, opacity: 0.78 },
  round: { alignItems: 'center', justifyContent: 'center' },
  glass: { backgroundColor: 'rgba(26, 26, 46, 0.44)', borderWidth: 1.6, borderColor: 'rgba(251, 248, 248, 0.62)' },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
});
