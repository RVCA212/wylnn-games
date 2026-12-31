/** The ride stands still: go on, begin again, or back to the rides. */
import { StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { BigButton } from './parts';
import { Panel } from './Panel';

export function Pause({ insets, ride, onResume, onAgain, onRides }: { insets: Insets; ride: string; onResume: () => void; onAgain: () => void; onRides: () => void }) {
  return (
    <Panel title={ride} insets={insets} onClose={onResume} testID="pause-panel">
      <View style={styles.buttons}>
        <BigButton label="RIDE ON" icon="play" testID="resume" size={22} style={styles.button} onPress={onResume} />
        <BigButton label="START AGAIN" icon="again" testID="restart" loud={false} size={22} style={styles.button} onPress={onAgain} />
        <BigButton label="ALL RIDES" icon="peaks" testID="rides" loud={false} size={22} style={styles.button} onPress={onRides} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: 10 },
  button: { flexGrow: 0, flexBasis: 'auto', alignSelf: 'stretch' },
});
