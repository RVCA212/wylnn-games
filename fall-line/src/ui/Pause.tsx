/** The ride stands still: go on, begin again, or back to the first screen. */
import { View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { Choice } from './parts';
import { Sheet } from './Sheet';

export function Pause({ insets, width, onResume, onAgain, onHome }: { insets: Insets; width: number; onResume: () => void; onAgain: () => void; onHome: () => void }) {
  return (
    <Sheet insets={insets} width={width} title="Paused" testID="pause-panel">
      <View>
        <Choice label="Ride on" testID="resume" loud onPress={onResume} />
        <Choice label="Restart" testID="restart" onPress={onAgain} />
        <Choice label="Home" testID="home" onPress={onHome} />
      </View>
    </Sheet>
  );
}
