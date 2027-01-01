/** A dark panel in the middle of the screen, over the clearing. */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { BigButton, Word } from './parts';
import { COLORS } from './theme';

export interface PanelProps {
  insets: Insets;
  width: number;
  height: number;
  title: string;
  /** How wide it wants to be. */
  wide: number;
  /** There is a button to go back. */
  onClose?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Panel({ insets, width, height, title, wide, onClose, children, style, testID }: PanelProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  const room = width - insets.left - insets.right - 24;
  return (
    <View style={[StyleSheet.absoluteFill, styles.all]} testID={testID}>
      <Animated.View style={[styles.panel, { width: Math.min(wide, room), maxHeight: height - insets.top - insets.bottom - 20, opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }, style]}>
        <View style={styles.head}>
          <Word text={title.toUpperCase()} size={22} face="heavy" />
          {onClose ? <BigButton label="Back" testID="close" size={12.5} height={38} onPress={onClose} /> : null}
        </View>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8, 11, 6, 0.42)' },
  panel: { backgroundColor: 'rgba(12, 15, 10, 0.9)', borderRadius: 8, borderWidth: 1, borderColor: COLORS.line, paddingHorizontal: 22, paddingTop: 16, paddingBottom: 18, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38 },
});
