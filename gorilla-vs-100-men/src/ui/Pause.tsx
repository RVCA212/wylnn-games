/** The fight waits. */
import { StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { Panel } from './Panel';
import { BigButton, Word } from './parts';

/** What the buttons do, in the order in which one needs them. */
const HELP = ['Swipe: hold it to keep hitting', 'Slam: throws down all around him', 'Grab, then Throw: one man knocks over many', 'Charge: gets him out of a crowd', 'Roar: when the ring is full. Heals, scares, makes him wild'] as const;

interface PauseProps {
  insets: Insets;
  width: number;
  height: number;
  onGo: () => void;
  onAgain: () => void;
  onHome: () => void;
}

export function Pause({ insets, width, height, onGo, onAgain, onHome }: PauseProps) {
  return (
    <Panel insets={insets} width={width} height={height} wide={470} title="Pause" testID="pause-panel">
      <View style={styles.help}>
        {HELP.map((line) => (
          <Word key={line} text={line} size={11.5} />
        ))}
      </View>
      <View style={styles.row}>
        <BigButton label="Go on" testID="go" loud size={19} height={52} onPress={onGo} style={styles.wide} />
        <BigButton label="Again" testID="again" height={52} onPress={onAgain} />
        <BigButton label="Home" testID="home" height={52} onPress={onHome} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  help: { gap: 11, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 12 },
  wide: { flexGrow: 1 },
});
