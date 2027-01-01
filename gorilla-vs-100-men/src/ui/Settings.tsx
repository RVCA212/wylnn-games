/** Sound, and which thumb does what. */
import { Pressable, StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Profile } from '../sim/profile';
import { Panel } from './Panel';
import { Word } from './parts';
import { COLORS } from './theme';

export type Setting = 'sound' | 'swapped';

interface SettingsProps {
  insets: Insets;
  width: number;
  height: number;
  profile: Profile;
  onChange: (setting: Setting) => void;
  onClose: () => void;
}

const LINES: readonly { key: Setting; label: string; on: string; off: string }[] = [
  { key: 'sound', label: 'Sound', on: 'On', off: 'Off' },
  { key: 'swapped', label: 'Stick', on: 'Right thumb', off: 'Left thumb' },
];

export function Settings({ insets, width, height, profile, onChange, onClose }: SettingsProps) {
  return (
    <Panel insets={insets} width={width} height={height} wide={400} title="Settings" onClose={onClose} testID="settings-panel">
      {LINES.map(({ key, label, on, off }) => (
        <Pressable key={key} testID={`set-${key}`} accessibilityRole="switch" accessibilityLabel={`${label}: ${profile[key] ? on : off}`} accessibilityState={{ checked: profile[key] }} onPress={() => onChange(key)} style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
          <Word text={label} size={14} />
          <View style={styles.value}>
            <Word text={profile[key] ? on : off} size={13} color={key === 'sound' && !profile[key] ? COLORS.quiet : COLORS.amber} />
          </View>
        </Pressable>
      ))}
    </Panel>
  );
}

const styles = StyleSheet.create({
  line: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: COLORS.line },
  value: { height: 36, minWidth: 110, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: COLORS.soft },
  pressed: { opacity: 0.6 },
});
