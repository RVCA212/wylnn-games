/** A panel that comes up from the lower edge, with its name and a button to close it. */
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { RoundButton } from './parts';
import { COLORS, LOUD } from './theme';

export interface PanelProps {
  title: string;
  insets: Insets;
  onClose: () => void;
  /** Tells how high the panel is, in points, for the camera behind it. */
  onCover?: (high: number) => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Panel({ title, insets, onClose, onCover, children, style, testID }: PanelProps) {
  const [come] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(come, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [come]);
  return (
    <Animated.View testID={testID} onLayout={(event) => onCover?.(event.nativeEvent.layout.height)} style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 12) + 12 }, style, { opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }] }]}>
      <View style={styles.head}>
        <Text style={[LOUD, styles.title]} accessibilityRole="header">
          {title}
        </Text>
        <RoundButton icon="close" label="Close" testID="close" size={42} style={styles.close} onPress={onClose} />
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, alignSelf: 'center', width: '100%', maxWidth: 560, marginHorizontal: 'auto', gap: 14, paddingTop: 16, paddingHorizontal: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'rgba(19, 25, 48, 0.95)' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 26, lineHeight: 32 },
  close: { backgroundColor: COLORS.navySoft, borderWidth: 0 },
});
