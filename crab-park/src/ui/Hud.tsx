/** What is on the glass during a ride. It decides nothing, and all touches go to the picture under it, see `ride/thumbs.ts`. */
import { memo, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import type { Call } from '../ride/calls';
import type { Hud as HudModel } from '../ride/run';
import type { Key, Pads, Spot } from '../ride/thumbs';
import { Icon, type IconName } from './parts';
import { BLACK, COLORS, EVEN } from './theme';

/** What of the buttons is seen to change. */
export interface Buttons {
  pressed: Readonly<Record<Key, boolean>>;
  holdsL: boolean;
  holdsR: boolean;
  inAir: boolean;
  /** Nobody uses the ring, so its name can stand under it. */
  freeL: boolean;
  freeR: boolean;
}

const at = ({ x, y, r }: Spot) => ({ left: x - r, top: y - r, width: r * 2, height: r * 2 });

function Round({ spot, on, holds = false, quiet, label, word, icon }: { spot: Spot; on: boolean; holds?: boolean; quiet: boolean; label: string; word?: string; icon?: IconName }) {
  const color = on || holds ? COLORS.onHot : COLORS.paper;
  return (
    <View style={[styles.round, at(spot), { borderRadius: spot.r, opacity: quiet && !on ? 0.6 : 1 }, on && styles.on, holds && styles.holds]} accessible accessibilityRole="button" accessibilityLabel={label}>
      {word ? <Text style={[BLACK, { color, fontSize: spot.r * (word.length > 3 ? 0.34 : 0.43) }]}>{word}</Text> : null}
      {icon ? <Icon name={icon} size={spot.r * 1.12} color={color} /> : null}
    </View>
  );
}

const Said = memo(function Said({ call }: { call: Call }) {
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    shown.setValue(0);
    const go = Animated.sequence([
      Animated.timing(shown, { toValue: 1, duration: 170, easing: Easing.out(Easing.back(1.8)), useNativeDriver: true }),
      ...(call.bad ? [] : [Animated.delay(2400), Animated.timing(shown, { toValue: 0, duration: 260, useNativeDriver: true })]),
    ]);
    go.start();
    return () => go.stop();
  }, [call, shown]);
  return (
    <Animated.View style={[styles.said, { opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]} accessibilityLiveRegion="polite" testID="call">
      <Text style={[BLACK, styles.title, call.bad && styles.titleBad]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
        {call.title}
      </Text>
      <Text style={styles.under}>
        {call.points ? <Text style={styles.points}>{`${call.points}  `}</Text> : null}
        {call.text}
      </Text>
    </Animated.View>
  );
});

export function Hud({ model, buttons, pads, insets, width }: { model: HudModel; buttons: Buttons; pads: Pads; insets: Insets; width: number }) {
  const { spots, rest } = pads;
  const { pressed, holdsL, holdsR, inAir, freeL, freeR } = buttons;
  const live = model.turned !== '' || model.grab !== '';
  const side = { left: insets.left + 190, right: insets.right + 190 };
  const first = model.lesson !== null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="hud">
      <View style={[styles.square, at(spots.menu)]} accessible accessibilityRole="button" accessibilityLabel="Menu">
        <Icon name="menu" size={24} />
      </View>
      <View style={[styles.speed, { left: spots.menu.x + 32, top: insets.top + 12 }]} accessible accessibilityLabel={`${model.speed} kilometres an hour`}>
        <Text style={[BLACK, EVEN, styles.kmh]}>{model.speed}</Text>
        <Text style={styles.unit}>km/h</Text>
      </View>
      <View style={[styles.square, at(spots.again)]} accessible accessibilityRole="button" accessibilityLabel="Try again">
        <Icon name="again" size={24} />
      </View>
      <Round spot={spots.pop} on={pressed.pop} quiet={inAir} label="Pop" word="POP" />
      <Round spot={spots.brake} on={pressed.brake} quiet={inAir} label="Brake" word="BRAKE" />
      <Round spot={spots.handL} on={pressed.handL} holds={holdsL} quiet={!inAir} label="Grab with the left hand" icon="mittenL" />
      <Round spot={spots.handR} on={pressed.handR} holds={holdsR} quiet={!inAir} label="Grab with the right hand" icon="mittenR" />
      {first ? (
        <>
          {freeL ? <Tag text="Turn" x={rest.left.x} y={rest.left.y + pads.left.radius} /> : null}
          {freeR ? <Tag text="Wind up and throw" x={rest.right.x} y={rest.right.y + pads.right.radius} /> : null}
        </>
      ) : null}
      <View style={[styles.top, side, { top: insets.top + 10 }]}>
        {model.lesson ? (
          <View style={styles.coach} testID="coach">
            <Text style={styles.coachText}>{model.lesson}</Text>
          </View>
        ) : null}
        {live ? (
          <View style={styles.live}>
            {model.turned ? <Text style={[BLACK, EVEN, styles.turned]}>{model.turned}</Text> : null}
            {model.grab ? <Text style={[styles.grab, EVEN, { opacity: model.holding ? 1 : 0.65 }]}>{model.grab}</Text> : null}
          </View>
        ) : model.call ? (
          <View style={{ maxWidth: width * 0.62 }}>
            <Said call={model.call} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Tag({ text, x, y }: { text: string; x: number; y: number }) {
  return (
    <View style={[styles.tag, { left: x - 80, top: y + 3 }]}>
      <Text style={styles.tagText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  round: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: COLORS.rim, backgroundColor: COLORS.glass },
  on: { backgroundColor: COLORS.hot, borderColor: COLORS.hot, transform: [{ scale: 0.94 }] },
  holds: { backgroundColor: COLORS.ok, borderColor: COLORS.ok, opacity: 1 },
  square: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: COLORS.glass },
  speed: { position: 'absolute', flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  kmh: { fontSize: 34, lineHeight: 40, color: COLORS.ink },
  unit: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  top: { position: 'absolute', alignItems: 'center', gap: 8 },
  coach: { maxWidth: 430, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: COLORS.ink },
  coachText: { color: COLORS.paper, fontSize: 14, lineHeight: 18.5, fontWeight: '600', textAlign: 'center' },
  live: { alignItems: 'center', gap: 5 },
  turned: { overflow: 'hidden', fontSize: 27, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 7, backgroundColor: COLORS.ink },
  grab: { overflow: 'hidden', color: COLORS.onHot, fontSize: 15, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: COLORS.ok },
  said: { alignItems: 'center' },
  title: { overflow: 'hidden', fontSize: 33, lineHeight: 42, paddingHorizontal: 14, borderRadius: 8, backgroundColor: COLORS.ink },
  titleBad: { color: COLORS.onHot, backgroundColor: COLORS.hot },
  under: { overflow: 'hidden', marginTop: 5, color: COLORS.ink, fontSize: 14, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: COLORS.paper },
  points: { fontWeight: '900', color: '#c93a06' },
  tag: { position: 'absolute', width: 160, alignItems: 'center' },
  tagText: { overflow: 'hidden', color: COLORS.paper, fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: COLORS.ink },
});
