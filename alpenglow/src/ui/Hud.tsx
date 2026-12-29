/**
 * What the player sees during a ride, over the picture: the points, a diamond for each jump that counts, and the
 * name of the trick. It shows a `HudModel` and decides nothing.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import speed from '../../assets/ui/speed.png';
import type { Advice } from '../sim/coach';
import type { HudModel } from '../sim/hud';
import type { Callout, Diamond as JumpState } from '../sim/session';
import { Diamond, Icon, RideButton, Slant, type DiamondLook } from './parts';
import { COLORS, EVEN, LOUD, points } from './theme';

const LOOKS: Record<JumpState, DiamondLook> = { later: 'dim', now: 'white', done: 'full', missed: 'dim' };

/** Jumps up a little whenever `at` changes. */
function useBump(at: unknown, much: number): Animated.Value {
  const [size] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    size.setValue(much);
    const spring = Animated.spring(size, { toValue: 1, friction: 6, tension: 190, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [at, much, size]);
  return size;
}

const Score = memo(function Score({ score, times, onWide }: { score: number; times: number; onWide: (width: number) => void }) {
  const size = useBump(score, 1.09);
  const chip = useBump(times, 1.45);
  return (
    <View style={styles.scoreColumn}>
      <Animated.View style={[styles.pill, { transform: [{ scale: size }] }]} onLayout={({ nativeEvent }) => onWide(Math.ceil(nativeEvent.layout.width))} accessible accessibilityLabel={`${score} points`}>
        <Icon name="peaks" size={26} color={COLORS.yellow} />
        <Text style={[LOUD, EVEN, styles.score]} testID="score">
          {points(score)}
        </Text>
      </Animated.View>
      {times > 1 ? (
        <Animated.View style={{ transform: [{ scale: chip }] }}>
          <Slant color={COLORS.yellow} height={24} pad={3}>
            <Text style={[LOUD, styles.times]}>{`×${times}`}</Text>
          </Slant>
        </Animated.View>
      ) : null}
    </View>
  );
});

const DIAMOND = 16;
const GAP = 8;

function Jump({ state }: { state: JumpState }) {
  const size = useBump(state, state === 'done' ? 1.9 : 1.25);
  return (
    <Animated.View style={{ transform: [{ scale: size }] }}>
      <Diamond look={LOOKS[state]} size={DIAMOND} />
    </Animated.View>
  );
}

const Jumps = memo(
  function Jumps({ diamonds }: { diamonds: readonly JumpState[] }) {
    return (
      <View style={styles.jumps} accessible accessibilityLabel={`${diamonds.filter((state) => state === 'done').length} of ${diamonds.length} jumps with a trick`}>
        {diamonds.map((state, i) => (
          <Jump key={i} state={state} />
        ))}
      </View>
    );
  },
  (a, b) => a.diamonds.join() === b.diamonds.join(),
);

/** How long the name of a trick is there, in milliseconds. */
const STAYS = 1500;
const HIGH = 46;
export const TAGS: Record<Callout['tag'], string> = { '': '', Perfect: COLORS.yellow, Shaky: '#ffb46b', Fall: '#ff8a70' };

/** Slanted capitals are about this wide, as a share of how high they are. */
const LETTER = 0.7;
/** What a name needs besides its letters: the edge of the screen, the lines of speed, and the ends of its plate. */
const ROUND_IT = 116;

/** The name of the trick flies in from the left, with lines of speed behind it, and is gone to the right. */
function Banner({ callout: { title, extras, points: worth, tag, big }, width }: { callout: Callout; width: number }) {
  const [way] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.sequence([
      Animated.spring(way, { toValue: 1, friction: 9, tension: 120, useNativeDriver: true }),
      Animated.delay(STAYS - 500),
      Animated.timing(out, { toValue: 1, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    show.start();
    return () => show.stop();
  }, [out, way]);
  const worthText = worth > 0 ? `+${points(worth)}` : '';
  // A short name has its points beside it. A long one has the whole width, and the points are below.
  const most = big ? 29 : 26;
  const room = Math.min(width, 520) - ROUND_IT;
  const long = title.length * LETTER * most + worthText.length * 14 + 40 > room;
  const size = Math.min(most, room / (title.length * LETTER));
  const x = Animated.add(way.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.7, 0] }), out.interpolate({ inputRange: [0, 1], outputRange: [0, width * 0.55] }));
  const opacity = out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const lines = way.interpolate({ inputRange: [0, 0.6, 1], outputRange: [60, 18, 0], extrapolate: 'clamp' });
  const plate = worthText ? (
    <Slant color={COLORS.yellow} height={long ? 38 : HIGH} pad={5} style={long ? styles.worthBelow : styles.worth}>
      <Text style={[LOUD, EVEN, styles.worthText]}>{worthText}</Text>
    </Slant>
  ) : null;
  return (
    <Animated.View style={[styles.banner, { opacity, transform: [{ translateX: x }, { scale: big && !long ? 1.06 : 1 }] }]} accessible accessibilityLabel={[title, ...extras, worthText, tag].filter(Boolean).join(', ')}>
      <View style={styles.bannerRow}>
        <Animated.View style={[styles.speed, { transform: [{ translateX: lines }] }]}>
          <Image source={speed} style={styles.speedPicture} resizeMode="stretch" fadeDuration={0} />
        </Animated.View>
        <Slant color={COLORS.navy} height={HIGH} pad={10}>
          <Text style={[LOUD, { fontSize: size }]} numberOfLines={1} testID="trick">
            {title.toUpperCase()}
          </Text>
        </Slant>
        {long ? null : plate}
      </View>
      {long ? plate : null}
      {tag || extras.length > 0 ? (
        <Text style={[LOUD, styles.tag]}>
          {extras.join(' · ')}
          {tag && extras.length > 0 ? ' · ' : ''}
          {tag ? <Text style={{ color: TAGS[tag] }}>{tag}</Text> : null}
        </Text>
      ) : null}
    </Animated.View>
  );
}

/** What a new rider can do now. */
function Hint({ advice, swapped }: { advice: Advice; swapped: boolean }) {
  const [shown] = useState(() => new Animated.Value(0));
  const [nudge] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const come = Animated.spring(shown, { toValue: 1, friction: 8, tension: 140, useNativeDriver: true });
    const go = Animated.loop(Animated.sequence([
      Animated.timing(nudge, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(nudge, { toValue: -1, duration: 840, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(nudge, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    come.start();
    go.start();
    return () => {
      come.stop();
      go.stop();
    };
  }, [nudge, shown]);
  const loud = advice.lesson === 'release';
  const left = (advice.about === 'dial') !== swapped;
  // The thumb goes to and fro for the dial and for another grab, down for a flip, and presses for the button.
  const move = advice.about === 'dial' || advice.lesson === 'aside' ? { translateX: nudge.interpolate({ inputRange: [-1, 1], outputRange: [-8, 3] }) } : advice.lesson === 'throw' ? { translateY: nudge.interpolate({ inputRange: [-1, 1], outputRange: [-5, 6] }) } : { scale: nudge.interpolate({ inputRange: [-1, 1], outputRange: [0.86, 1.08] }) };
  return (
    <Animated.View
      style={[styles.hint, advice.about !== '' && (left ? styles.hintLeft : styles.hintRight), loud && styles.hintLoud, { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
      accessibilityLiveRegion="polite"
    >
      {advice.about === '' || loud ? null : (
        <Animated.View style={{ transform: [move] }}>
          <Icon name="thumb" size={24} color={COLORS.yellow} />
        </Animated.View>
      )}
      <Text style={[styles.hintText, loud && styles.hintTextLoud]} testID="hint">
        {advice.text}
      </Text>
    </Animated.View>
  );
}

export interface HudProps {
  model: HudModel;
  insets: Insets;
  width: number;
  /** Where the controls begin, in points from the upper edge. */
  floor: number;
  height: number;
  swapped: boolean;
  /** Under the menu it gives no advice. */
  paused: boolean;
  onMenu: () => void;
}

export const Hud = memo(function Hud({ model, insets, width, height, floor, swapped, paused, onMenu }: HudProps) {
  const top = insets.top + 8;
  const left = insets.left + 14;
  // The diamonds are in the middle, or on a narrow phone right after a long score.
  const [wide, setWide] = useState(90);
  const jumps = model.diamonds.length * (DIAMOND + GAP) - GAP;
  const jumpsLeft = Math.max((width - jumps) / 2 + 9, left + wide + 12);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={[styles.top, { top, left }]} pointerEvents="none">
        <Score score={model.score} times={model.times} onWide={setWide} />
      </View>
      <View style={[styles.top, { top: top + 11, left: jumpsLeft }]} pointerEvents="none">
        <Jumps diamonds={model.diamonds} />
      </View>
      {model.callout ? (
        <View style={[styles.bannerPlace, { top: Math.max(insets.top + 92, height * 0.19) }]} pointerEvents="none">
          <Banner key={model.callout.id} callout={model.callout} width={width} />
        </View>
      ) : null}
      {model.advice && !paused ? (
        <View style={[styles.hintPlace, { bottom: height - floor + 14 }]} pointerEvents="none">
          <Hint key={model.advice.lesson} advice={model.advice} swapped={swapped} />
        </View>
      ) : null}
      {/* Under the pause button of the app. */}
      <RideButton icon="menu" label="Menu" testID="menu" size={36} onPress={onMenu} style={[styles.menu, { top: insets.top + 58, right: insets.right + 14 }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  top: { position: 'absolute' },
  scoreColumn: { alignItems: 'flex-start', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', height: 40, paddingLeft: 10, paddingRight: 15, gap: 7, borderRadius: 13, backgroundColor: COLORS.navy },
  score: { fontSize: 24, lineHeight: 29, minWidth: 30, textAlign: 'center' },
  times: { fontSize: 15, lineHeight: 19, color: COLORS.navy },
  jumps: { flexDirection: 'row', gap: GAP },
  bannerPlace: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  banner: { alignItems: 'center' },
  bannerRow: { flexDirection: 'row', alignItems: 'center' },
  speed: { marginRight: -8 },
  speedPicture: { width: 52, height: 40, tintColor: COLORS.yellow },
  worth: { marginLeft: -9 },
  worthBelow: { alignSelf: 'flex-end', marginTop: -5, marginRight: 14 },
  worthText: { fontSize: 23, lineHeight: 28, color: COLORS.navy },
  tag: { marginTop: 5, fontSize: 18, lineHeight: 23, textShadowColor: 'rgba(12, 18, 44, 0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  hintPlace: { position: 'absolute', left: 16, right: 16 },
  hint: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 8, maxWidth: 330, paddingVertical: 10, paddingHorizontal: 15, borderRadius: 16, backgroundColor: COLORS.panel },
  hintLeft: { alignSelf: 'flex-start' },
  hintRight: { alignSelf: 'flex-end' },
  hintText: { flexShrink: 1, color: COLORS.white, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  hintLoud: { backgroundColor: COLORS.yellow },
  hintTextLoud: { color: COLORS.navy, fontSize: 24, lineHeight: 29, fontWeight: '900', fontStyle: 'italic' },
  menu: { position: 'absolute' },
});
