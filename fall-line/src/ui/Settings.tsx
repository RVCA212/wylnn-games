/** What each player can have their own way. */
import { StyleSheet, Switch, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Profile } from '../sim/profile';
import { NARROW } from './parts';
import { Sheet } from './Sheet';
import { COLORS } from './theme';

export type Setting = 'sound' | 'ghost' | 'metric' | 'swapped';

const SETTINGS: readonly { key: Setting; name: string; note: string }[] = [
  { key: 'sound', name: 'Sound', note: 'Snow, wind and everything else' },
  { key: 'ghost', name: 'Ghost', note: 'Your best ride comes along' },
  { key: 'metric', name: 'Kilometres', note: 'Show km/h instead of mph' },
  { key: 'swapped', name: 'Steer with the right', note: 'Jump and brake are on the left then' },
];

export function Settings({ insets, width, profile, onSetting, onClose }: { insets: Insets; width: number; profile: Profile; onSetting: (setting: Setting) => void; onClose: () => void }) {
  return (
    <Sheet insets={insets} width={width} title="Settings" onClose={onClose} testID="settings-panel">
      <View>
        {SETTINGS.map(({ key, name, note }) => (
          <View key={key} style={styles.row}>
            <View style={styles.words}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.note}>{note}</Text>
            </View>
            <Switch
              value={profile[key]}
              onValueChange={() => onSetting(key)}
              accessibilityLabel={name}
              testID={`setting-${key}`}
              trackColor={{ false: 'rgba(26, 26, 46, 0.18)', true: COLORS.orange }}
              thumbColor={COLORS.white}
              ios_backgroundColor="rgba(26, 26, 46, 0.18)"
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: COLORS.line },
  words: { flex: 1 },
  name: { ...NARROW, color: COLORS.ink, fontSize: 20, lineHeight: 25 },
  note: { ...NARROW, color: COLORS.quiet, fontSize: 15, lineHeight: 19 },
});
