/** The first screen: the name of the game, the best time, and a menu on the snow. The racer waits at the gate behind it. */
import { Image, StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import logo from '../../assets/ui/logo.png';
import tracks from '../../assets/ui/tracks.png';
import { medalOf, type Profile } from '../sim/profile';
import { timeText } from '../sim/words';
import { RUN } from '../world/runs';
import { Choice, Medal, Plate, Word } from './parts';
import { COLORS } from './theme';

/** The name of the game, over the picture. `best`: the best time, once there is one. */
export function Name({ insets, width, best }: { insets: Insets; width: number; best?: number | undefined }) {
  const wide = Math.min(width * 0.76, 400);
  const medal = medalOf(RUN, best);
  return (
    <View style={[styles.name, { top: insets.top + 20, left: insets.left + 20 }]} pointerEvents="none">
      <Image source={logo} style={{ width: wide, height: (wide * 250) / 1000 }} resizeMode="contain" fadeDuration={0} accessibilityLabel="Fall Line" accessibilityRole="header" />
      <Word text="Three ways down. One clock." size={11.5} color={COLORS.ink} style={styles.motto} />
      {best ? (
        <Plate color={COLORS.panel} height={34} style={styles.best}>
          {medal > 0 ? <Medal medal={medal} size={24} /> : null}
          <Word text="Your best" size={9.5} style={styles.label} />
          <Word text={timeText(best)} size={13} face="heavy" even testID="best" />
        </Plate>
      ) : null}
    </View>
  );
}

export interface TitleProps {
  insets: Insets;
  width: number;
  height: number;
  profile: Profile;
  onStart: () => void;
  onRanks: () => void;
  onSettings: () => void;
}

export function Title({ insets, width, height, profile, onStart, onRanks, onSettings }: TitleProps) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="title">
      <Name insets={insets} width={width} best={profile.best[RUN.id]} />
      <View style={[styles.menu, { left: insets.left + 22, bottom: Math.max(insets.bottom, height * 0.05) + 12 }]} pointerEvents="box-none">
        <Image source={tracks} style={styles.tracks} resizeMode="stretch" fadeDuration={0} />
        <Choice label="Drop in" testID="start" loud onPress={onStart} />
        <Choice label="Leaderboard" testID="ranks" onPress={onRanks} />
        <Choice label="Settings" testID="settings" onPress={onSettings} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { position: 'absolute', alignItems: 'flex-start' },
  motto: { marginTop: 10, marginLeft: 3 },
  best: { marginTop: 14, marginLeft: -3 },
  label: { marginHorizontal: 7 },
  menu: { position: 'absolute', paddingLeft: 42 },
  // The tracks of two skis come down to the first line of the menu, where the dot is, and go on past the others.
  tracks: { position: 'absolute', left: 0, top: -46, width: 28, height: 230 },
});
