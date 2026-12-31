/** The words and the small buttons over the ride. The clock, the speed and the controls are part of the picture, see `render/dash.ts`. */
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Note } from '../sim/hud';
import { MEDALS, type Outcome } from '../sim/profile';
import { Medal, Plate, RideButton, Word } from './parts';
import { COLORS } from './theme';

/** It jumps up a little when it comes. */
function Pop({ children, testID }: { children: ReactNode; testID?: string }) {
  const [size] = useState(() => new Animated.Value(0.75));
  useEffect(() => {
    const spring = Animated.spring(size, { toValue: 1, friction: 6, tension: 190, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [size]);
  return (
    <Animated.View style={[styles.pop, { transform: [{ scale: size }] }]} testID={testID}>
      {children}
    </Animated.View>
  );
}

function Sign({ note: { text, tone }, width }: { note: Note; width: number }) {
  return (
    <Plate color={COLORS.panel} height={36} pad={11}>
      <Word text={text} size={11.5} fit={width - 130} color={tone > 0 ? COLORS.ahead : tone < 0 ? COLORS.behind : COLORS.white} />
    </Plate>
  );
}

/** What the ride has brought, right after the finish line. */
function endOf({ millis, before, record, medal, had }: Outcome): Note[] {
  const notes: Note[] = [];
  if (medal > had) notes.push({ text: `${MEDALS[medal - 1]} medal`, tone: 0 });
  if (before !== null) notes.push(record ? { text: `New best, by ${((before - millis) / 1000).toFixed(3)}`, tone: 1 } : { text: `${((millis - before) / 1000).toFixed(3)} behind your best`, tone: -1 });
  else if (medal === 0) notes.push({ text: 'First time down', tone: 0 });
  return notes;
}

export interface HudProps {
  note: Note | null;
  /** The ride is over, and this is what it was. */
  outcome: Outcome | null;
  insets: Insets;
  width: number;
  /** Where the small buttons and the words begin, in points from the top. */
  top: number;
  onPause: () => void;
  onRestart: () => void;
}

export const Hud = memo(function Hud({ note, outcome, insets, width, top, onPause, onRestart }: HudProps) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {outcome ? null : (
        <>
          <RideButton icon="pause" label="Pause" testID="pause" style={[styles.button, { top, left: insets.left + 13 }]} onPress={onPause} />
          <RideButton icon="again" label="Restart" testID="quick-restart" style={[styles.button, { top, right: insets.right + 13 }]} onPress={onRestart} />
        </>
      )}
      <View style={[styles.notes, { top: top + 42 }]} pointerEvents="none">
        {outcome ? (
          <Pop testID="finished">
            {outcome.medal > outcome.had ? <Medal medal={outcome.medal} size={76} /> : null}
            {endOf(outcome).map((line) => (
              <Sign key={line.text} note={line} width={width} />
            ))}
          </Pop>
        ) : note ? (
          <Pop key={note.text} testID="note">
            <Sign note={note} width={width} />
          </Pop>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  button: { position: 'absolute' },
  notes: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pop: { alignItems: 'center', gap: 6 },
});
