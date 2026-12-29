/** The buttons of the game. */
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { EDGE, GOLD, INK, PANEL, PAPER } from './theme';

const ACTIVATE = [{ name: 'activate' as const }];
/** A finger that moves this far on a button has gone somewhere else, in screen points. */
const TAP_SLOP = 30;

export interface TapProps {
  label: string;
  testID?: string;
  /** The finger has come down. The swing listens to this: it is the moment that counts. */
  onDown?: (event: GestureResponderEvent) => void;
  /** The finger has come up again where it came down. */
  onPress?: () => void;
  disabled?: boolean;
  /** For one of a few choices: whether it is the one that counts. */
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/**
 * Something to tap. It listens to the touches on it directly, and not as a `Pressable`: the picture under
 * the panels takes the finger that aims, and while it does, React Native gives no other view a press.
 */
export function Tap({ label, testID, onDown, onPress, disabled, selected, style, pressedStyle, children }: TapProps) {
  const [pressed, setPressed] = useState(false);
  const from = useRef<{ x: number; y: number } | null>(null);
  const begin = (event: GestureResponderEvent) => {
    if (disabled) return;
    const finger = event.nativeEvent.changedTouches[0] ?? event.nativeEvent;
    from.current = { x: finger.pageX, y: finger.pageY };
    setPressed(true);
    onDown?.(event);
  };
  const end = (event: GestureResponderEvent) => {
    const finger = event.nativeEvent.changedTouches[0] ?? event.nativeEvent;
    const start = from.current;
    from.current = null;
    setPressed(false);
    if (!disabled && start && Math.hypot(finger.pageX - start.x, finger.pageY - start.y) < TAP_SLOP) onPress?.();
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
      accessibilityState={{ disabled: disabled === true, selected }}
      accessibilityActions={ACTIVATE}
      onAccessibilityAction={() => (disabled ? undefined : onPress?.())}
      hitSlop={6}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onTouchStart={begin}
      onTouchEnd={end}
      onTouchCancel={cancel}
      style={[style, pressed && (pressedStyle ?? styles.pressed), disabled && styles.disabled]}
    >
      {children}
    </View>
  );
}

/** A wide button with a word on it. The golden one is the way forward. */
export function Wide({ label, testID, onPress, tone, note }: { label: string; testID?: string; onPress: () => void; tone?: 'go' | 'quiet'; note?: string }) {
  return (
    <Tap label={label} testID={testID} onPress={onPress} style={[styles.wide, tone === 'go' && styles.wideGo, tone === 'quiet' && styles.wideQuiet]}>
      <Text style={[styles.wideLabel, tone === 'go' && styles.wideLabelGo]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {label}
      </Text>
      {note ? <Text style={[styles.wideNote, tone === 'go' && styles.wideNoteGo]}>{note}</Text> : null}
    </Tap>
  );
}

/** One of a few choices side by side. */
export function Choice<T extends string>({ options, value, onChange, testID, columns }: { options: ReadonlyArray<{ id: T; name: string }>; value: T; onChange: (id: T) => void; testID: string; columns?: number }) {
  // So many side by side, and the rest below.
  const basis = `${Math.floor(100 / (columns ?? options.length)) - 3}%` as const;
  return (
    <View style={styles.choice}>
      {options.map((option) => (
        <Tap key={option.id} label={option.name} testID={`${testID}-${option.id}`} onPress={() => onChange(option.id)} selected={option.id === value} style={[styles.option, { flexBasis: basis }, option.id === value && styles.optionOn]}>
          <Text style={[styles.optionLabel, option.id === value && styles.optionLabelOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {option.name}
          </Text>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.35 },
  wide: { minHeight: 50, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: PANEL, borderWidth: 1, borderColor: EDGE },
  wideGo: { backgroundColor: GOLD, borderColor: GOLD },
  wideQuiet: { backgroundColor: 'transparent' },
  wideLabel: { color: PAPER, fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
  wideLabelGo: { color: INK },
  wideNote: { color: PAPER, opacity: 0.75, fontSize: 12, marginTop: 1 },
  wideNoteGo: { color: INK },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { flexGrow: 1, minHeight: 40, borderRadius: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: EDGE, backgroundColor: 'rgba(247, 242, 227, 0.06)' },
  optionOn: { backgroundColor: PAPER, borderColor: PAPER },
  optionLabel: { color: PAPER, fontSize: 14, fontWeight: '600' },
  optionLabelOn: { color: INK },
});
