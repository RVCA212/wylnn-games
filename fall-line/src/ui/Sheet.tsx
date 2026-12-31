/** A light panel that comes up from the lower edge. An orange line runs along its slanted upper edge. */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import edge from '../../assets/ui/edge.png';
import { BigButton, Word } from './parts';
import { COLORS } from './theme';

export interface SheetProps {
  insets: Insets;
  width: number;
  title?: string;
  /** There is a button to go back. */
  onClose?: () => void;
  /** Tells how high the panel is, in points, for the camera behind it. */
  onCover?: (high: number) => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The room between the left and the right side of what is on a panel. */
export const roomOf = (width: number, { left, right }: Insets): number => Math.min(width - left - right, 560) - 44;

export function Sheet({ insets, width, title, onClose, onCover, children, style, testID }: SheetProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  return (
    <Animated.View testID={testID} onLayout={(event) => onCover?.(event.nativeEvent.layout.height)} style={[styles.sheet, { opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [140, 0] }) }] }]}>
      <Image source={edge} style={{ width: '100%', height: Math.round(Math.min(width * 0.085, 44)), marginBottom: -1 }} resizeMode="stretch" fadeDuration={0} />
      <View style={styles.paper}>
        <View style={[styles.inside, { paddingBottom: Math.max(insets.bottom, 12) + 10, paddingLeft: insets.left + 22, paddingRight: insets.right + 22 }, style]}>
          {title ? <Word text={title} size={27} face="heavy" fit={roomOf(width, insets)} color={COLORS.ink} /> : null}
          {children}
          {onClose ? <BigButton label="Back" testID="close" size={12.5} height={42} loud={false} style={styles.back} onPress={onClose} /> : null}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  paper: { backgroundColor: COLORS.paper },
  inside: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: 6, gap: 14 },
  back: { width: 92 },
});
