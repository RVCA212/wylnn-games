/** The small parts that all panels are made of. */
import { useRef, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import again from '../../assets/ui/again.png';
import board from '../../assets/ui/board.png';
import cap from '../../assets/ui/cap.png';
import check from '../../assets/ui/check.png';
import close from '../../assets/ui/close.png';
import jacket from '../../assets/ui/jacket.png';
import left from '../../assets/ui/left.png';
import lock from '../../assets/ui/lock.png';
import menu from '../../assets/ui/menu.png';
import peaks from '../../assets/ui/peaks.png';
import play from '../../assets/ui/play.png';
import ranks from '../../assets/ui/ranks.png';
import right from '../../assets/ui/right.png';
import sliders from '../../assets/ui/sliders.png';
import star from '../../assets/ui/star.png';
import thumb from '../../assets/ui/thumb.png';
import { COLORS, EVEN, LOUD } from './theme';

const ICONS = { again, board, check, close, jacket, left, lock, menu, peaks, play, ranks, right, sliders, star, thumb };
export type IconName = keyof typeof ICONS;

export function Icon({ name, size, color = COLORS.white }: { name: IconName; size: number; color?: string }) {
  return <Image source={ICONS[name]} style={{ width: size, height: size, tintColor: color }} resizeMode="contain" fadeDuration={0} />;
}

/** A panel with slanted ends, as the signs beside a race have them. */
export function Slant({ color, height, children, style, pad = 8 }: { color: string; height: number; children?: ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  const end = { width: Math.round(height * 0.26), height, tintColor: color };
  return (
    <View style={[styles.slant, { height }, style]}>
      <Image source={cap} style={end} resizeMode="stretch" fadeDuration={0} />
      <View style={[styles.slantMiddle, { backgroundColor: color, paddingHorizontal: pad }]}>{children}</View>
      <Image source={cap} style={[end, styles.turned]} resizeMode="stretch" fadeDuration={0} />
    </View>
  );
}

export type DiamondLook = 'full' | 'open' | 'dim' | 'white' | 'way';
const DIAMOND_COLORS: Record<DiamondLook, string> = { full: COLORS.yellow, open: 'transparent', dim: 'rgba(23, 29, 54, 0.6)', white: COLORS.white, way: COLORS.navy };

/** The sign of a jump that is done, and of a goal that was reached. */
export function Diamond({ look, size }: { look: DiamondLook; size: number }) {
  const side = size * 0.74;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: side,
          height: side,
          borderRadius: side * 0.2,
          transform: [{ rotate: '45deg' }],
          backgroundColor: DIAMOND_COLORS[look],
          borderWidth: look === 'open' ? Math.max(1.5, size * 0.09) : look === 'dim' ? 1 : look === 'way' ? 2 : 0,
          borderColor: look === 'way' ? COLORS.ice : COLORS.faint,
        }}
      />
    </View>
  );
}

interface ButtonProps {
  label: string;
  testID?: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** The big button of a panel. `loud` is the one that most players want. */
export function BigButton({ label, testID, onPress, disabled = false, loud = true, icon, style, size = 24 }: ButtonProps & { loud?: boolean; icon?: IconName; size?: number }) {
  const [front, back] = disabled ? [COLORS.faint, COLORS.navySoft] : loud ? [COLORS.navy, COLORS.yellow] : [COLORS.white, COLORS.navySoft];
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.big, style, pressed && styles.pressed]}>
      <Slant color={back} height={58} style={styles.stretch}>
        <View style={styles.bigInside}>
          {icon ? <Icon name={icon} size={size} color={front} /> : null}
          <Text style={[LOUD, { flexShrink: 1, color: front, fontSize: size }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {label}
          </Text>
        </View>
      </Slant>
    </Pressable>
  );
}

/** A round button with an icon. */
export function RoundButton({ label, testID, onPress, icon, size = 48, style, disabled = false }: ButtonProps & { icon: IconName; size?: number }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { width: size, height: size, borderRadius: size / 2 }, style, pressed && styles.pressed, disabled && styles.off]}
    >
      <Icon name={icon} size={size * 0.52} />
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
export function RideButton({ label, testID, onPress, icon, size = 40, style }: ButtonProps & { icon: IconName; size?: number }) {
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
      hitSlop={8}
      onTouchStart={begin}
      onTouchEnd={end}
      onTouchCancel={cancel}
      style={[styles.round, { width: size, height: size, borderRadius: size / 2 }, style, pressed && styles.pressed]}
    >
      <Icon name={icon} size={size * 0.52} />
    </View>
  );
}

/** A number with its name under it. */
export function Fact({ name, value }: { name: string; value: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${name}: ${value}`}>
      <Text style={[LOUD, EVEN, styles.factValue]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.factName}>{name}</Text>
    </View>
  );
}

/** A line of small words over a list. */
export function Heading({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.heading, style]}>{children}</Text>;
}

const styles = StyleSheet.create({
  slant: { flexDirection: 'row', alignItems: 'stretch' },
  // One point over the ends: so there is never a gap between the pieces.
  slantMiddle: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: -1 },
  turned: { transform: [{ rotate: '180deg' }] },
  stretch: { alignSelf: 'stretch' },
  big: { flexGrow: 1, flexBasis: 0 },
  bigInside: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  round: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.panel, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.55)' },
  pressed: { opacity: 0.72, transform: [{ scale: 0.96 }] },
  off: { opacity: 0.35 },
  fact: { alignItems: 'flex-start' },
  factValue: { fontSize: 18, lineHeight: 23 },
  factName: { color: COLORS.quiet, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  heading: { color: COLORS.quiet, fontSize: 13, lineHeight: 18, fontWeight: '700', letterSpacing: 0.4 },
});
