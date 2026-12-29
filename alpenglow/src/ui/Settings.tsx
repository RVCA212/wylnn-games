/** What each player can have their own way. */
import { StyleSheet, Switch, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Profile } from '../sim/profile';
import { Panel } from './Panel';
import { COLORS } from './theme';

export type Setting = 'sound' | 'slowMotion' | 'swapped';

const SETTINGS: readonly { key: Setting; name: string; note: string }[] = [
  { key: 'sound', name: 'Sound', note: 'Snow, wind and everything else' },
  { key: 'slowMotion', name: 'Slow motion', note: 'Time slows down in big tricks' },
  { key: 'swapped', name: 'Dial on the right', note: 'The button is on the left then' },
];

export function Settings({ insets, profile, onSetting, onClose }: { insets: Insets; profile: Profile; onSetting: (setting: Setting) => void; onClose: () => void }) {
  return (
    <Panel title="Settings" insets={insets} onClose={onClose} testID="settings-panel">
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
              trackColor={{ false: 'rgba(255, 255, 255, 0.22)', true: COLORS.yellow }}
              thumbColor={profile[key] ? COLORS.navy : COLORS.white}
              ios_backgroundColor="rgba(255, 255, 255, 0.22)"
            />
          </View>
        ))}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: COLORS.line },
  words: { flex: 1 },
  name: { color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  note: { color: COLORS.quiet, fontSize: 14, lineHeight: 19, fontWeight: '500' },
});
