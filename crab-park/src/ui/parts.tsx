/** The small parts that the panels are made of. */
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import again from '../../assets/ui/again.png';
import close from '../../assets/ui/close.png';
import menu from '../../assets/ui/menu.png';
import mittenL from '../../assets/ui/mittenL.png';
import mittenR from '../../assets/ui/mittenR.png';
import play from '../../assets/ui/play.png';
import { BLACK, COLORS } from './theme';

const ICONS = { again, close, menu, mittenL, mittenR, play };
export type IconName = keyof typeof ICONS;

export function Icon({ name, size, color = COLORS.paper }: { name: IconName; size: number; color?: string }) {
  return <Image source={ICONS[name]} style={{ width: size, height: size, tintColor: color }} resizeMode="contain" fadeDuration={0} />;
}

export function BigButton({ label, icon, testID, onPress }: { label: string; icon?: IconName; testID?: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.big, pressed && styles.pressed]}>
      {icon ? <Icon name={icon} size={20} color={COLORS.onHot} /> : null}
      <Text style={[BLACK, styles.bigText]}>{label}</Text>
    </Pressable>
  );
}

/** One of a few things to choose from, or a plain button when `on` is left out. */
export function Chip({ label, on = false, testID, onPress }: { label: string; on?: boolean; testID?: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function Heading({ children }: { children: string }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Words({ children }: { children: ReactNode }) {
  return <Text style={styles.words}>{children}</Text>;
}

export function Switch({ label, on, testID, onPress }: { label: string; on: boolean; testID?: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={onPress} style={({ pressed }) => [styles.switch, pressed && styles.pressed]}>
      <Text style={styles.switchText}>{label}</Text>
      <View style={[styles.track, on && styles.trackOn]}>
        <View style={[styles.knob, on && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  big: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 50, paddingHorizontal: 26, borderRadius: 9, backgroundColor: COLORS.hot },
  bigText: { color: COLORS.onHot, fontSize: 19 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  chip: { minHeight: 44, paddingHorizontal: 15, justifyContent: 'center', borderRadius: 8, backgroundColor: COLORS.ink3 },
  chipOn: { backgroundColor: COLORS.paper },
  chipText: { color: COLORS.paper, fontSize: 15, fontWeight: '600' },
  chipTextOn: { color: COLORS.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heading: { marginTop: 20, marginBottom: 8, color: COLORS.dim, fontSize: 13, fontWeight: '700' },
  words: { color: COLORS.dim, fontSize: 14, lineHeight: 20 },
  switch: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  switchText: { flexShrink: 1, color: COLORS.paper, fontSize: 16, fontWeight: '600' },
  track: { width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: COLORS.ink3 },
  trackOn: { backgroundColor: COLORS.hot },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: COLORS.paper },
  knobOn: { transform: [{ translateX: 20 }] },
});
