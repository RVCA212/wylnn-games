/**
 * The panels over the course while a hole is played: the hole and the score, the wind, the club in hand, the
 * buttons, and the words about a shot. It shows a `HudModel` and reports taps; it decides nothing.
 *
 * The swing meter itself is not here: it is drawn into the picture of the course, where it is never a frame
 * late. The panels only put words round it.
 */
import { memo, useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import type { Insets } from '@wylnn/sdk';
import { METER_BALL, powerPlace } from '../render/overlay';
import type { Bar } from '../render/show';
import { Tap } from './Buttons';
import type { HudModel } from './hudModel';
import { EDGE, FAINT, FLAG, GOLD, GRASS, INK, MUTED, PANEL, PANEL_LIGHT, PAPER } from './theme';

export interface HudProps {
  model: HudModel;
  insets: Insets;
  width: number;
  height: number;
  /** Where the meter is drawn, in points. */
  bar: Bar;
  /** A finger came down to swing. */
  onSwing: (event: GestureResponderEvent) => void;
  onClub: (longer: boolean) => void;
  onType: () => void;
  onShape: () => void;
  onCaddie: () => void;
  onAngle: () => void;
  onMenu: () => void;
  onSkip: () => void;
}

const SWING_SIZE = 92;
const SHAPES = ['Draw', 'Straight', 'Fade'] as const;

/** An arrow that points up, drawn from two views: it turns to where the wind blows. */
function Arrow({ turn }: { turn: number }) {
  return (
    <View style={[styles.arrow, { transform: [{ rotate: `${turn}deg` }] }]}>
      <View style={styles.arrowHead} />
      <View style={styles.arrowShaft} />
    </View>
  );
}

/** The hole, the stroke and the score. A tap opens the card and the menu. */
function Top({ model, insets, onMenu }: Pick<HudProps, 'model' | 'insets' | 'onMenu'>) {
  return (
    <Tap label="Scorecard and menu" testID="menu" onPress={onMenu} style={[styles.top, { top: insets.top + 8, left: insets.left + 10 }]}>
      <View style={styles.badge}>
        <Text style={styles.badgeNote}>HOLE</Text>
        <Text style={styles.badgeNumber} testID="hud-hole">
          {model.holeNumber}
        </Text>
      </View>
      <View style={styles.topWords}>
        <Text style={styles.topLine} numberOfLines={1}>{`Par ${model.par} · ${model.holeLength}`}</Text>
        <Text style={styles.topSub} numberOfLines={1} testID="hud-score">{`Shot ${model.stroke} · ${model.total}${model.thru > 0 ? ` thru ${model.thru}` : ''}`}</Text>
      </View>
      <View style={styles.burger}>
        <View style={styles.burgerLine} />
        <View style={styles.burgerLine} />
        <View style={styles.burgerLine} />
      </View>
    </Tap>
  );
}

function Wind({ model, insets }: Pick<HudProps, 'model' | 'insets'>) {
  return (
    <View style={[styles.wind, { top: insets.top + 64, right: insets.right + 10 }]} pointerEvents="none" accessibilityLabel={`Wind ${model.windSpeed}`}>
      <Arrow turn={model.windTurn} />
      <Text style={styles.windSpeed} testID="hud-wind">
        {model.windSpeed}
      </Text>
      <Text style={styles.windNote} numberOfLines={1}>
        {model.windWord}
      </Text>
    </View>
  );
}

/** Words that jump onto the screen and stay: how the swing was. A new swing is a new one of these. */
function Verdict({ title, detail, tone, top }: { title: string; detail: string; tone: number; top: number }) {
  const [size] = useState(() => new Animated.Value(1.5));
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const jump = Animated.parallel([Animated.spring(size, { toValue: 1, friction: 6, tension: 160, useNativeDriver: true }), Animated.timing(shown, { toValue: 1, duration: 80, useNativeDriver: true })]);
    jump.start();
    return () => jump.stop();
  }, [shown, size]);
  const color = tone > 0.7 ? GOLD : tone > 0 ? PAPER : tone > -0.6 ? '#FFB36B' : FLAG;
  return (
    <Animated.View style={[styles.verdict, { top, opacity: shown, transform: [{ scale: size }] }]} pointerEvents="none">
      <Text style={[styles.verdictTitle, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="hud-swing">
        {title.toUpperCase()}
      </Text>
      {detail ? (
        <Text style={styles.verdictDetail} numberOfLines={2}>
          {detail}
        </Text>
      ) : null}
    </Animated.View>
  );
}

function HudPanels({ model, insets, width, height, bar, onSwing, onClub, onType, onShape, onCaddie, onAngle, onMenu, onSkip }: HudProps) {
  const { phase } = model;
  const aiming = phase === 'aim';
  const swinging = phase === 'swing';
  const barLeft = bar.x - bar.width / 2;
  const barTop = bar.y - bar.height / 2;
  const room = width - insets.left - insets.right;
  // On a narrow phone the buttons come nearer to the edges and to each other, and say less.
  const narrow = room < 350;
  const edge = narrow ? 6 : 10;
  const column = Math.max(96, Math.min(150, (room - SWING_SIZE - (narrow ? 24 : 40)) / 2));
  const base = insets.bottom + 12;
  const putt = model.clubId === 'P';

  if (phase === 'holeDone' || phase === 'roundDone') return null;

  if (phase === 'intro') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={[styles.intro, { top: insets.top + height * 0.1 }]} pointerEvents="none">
          <Text style={styles.introNote}>{`HOLE ${model.holeNumber}`}</Text>
          <Text style={styles.introName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="intro-name">
            {model.holeName}
          </Text>
          <Text style={styles.introPar}>{`Par ${model.par} · ${model.holeLength}`}</Text>
        </View>
        <Tap label="Skip" testID="skip" onPress={onSkip} style={[styles.skip, { bottom: insets.bottom + 26 }]}>
          <Text style={styles.skipLabel}>Tap to play</Text>
        </Tap>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Top model={model} insets={insets} onMenu={onMenu} />
      <Wind model={model} insets={insets} />

      {aiming ? (
        <View style={[styles.info, { bottom: height - barTop + 26, left: insets.left + 14, right: insets.right + 14 }]} pointerEvents="none">
          <Text style={styles.infoLine} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            <Text style={styles.strong} testID="hud-pin">
              {model.toPin}
            </Text>
            {' to the hole · '}
            <Text style={model.lieBad ? styles.bad : styles.strong} testID="hud-lie">
              {model.lie}
            </Text>
          </Text>
          {model.markNote ? (
            <Text style={styles.markNote} numberOfLines={1} testID="hud-mark">
              {model.markNote}
            </Text>
          ) : null}
          {model.tip ? (
            <Text style={styles.tip} numberOfLines={2}>
              {model.tip}
            </Text>
          ) : null}
        </View>
      ) : null}

      {aiming || swinging ? (
        <>
          {/* The distance of the shot, over the mark on the meter. */}
          <Text style={[styles.carry, { left: barLeft + powerPlace(model.targetPower) * bar.width - 50, top: barTop - 21 }]} numberOfLines={1} testID="hud-carry">
            {model.carry}
          </Text>
          <Text style={[styles.under, { left: barLeft + METER_BALL * bar.width - 40, top: barTop + bar.height + 5 }]}>BALL</Text>
          {model.hint ? (
            <Text style={[styles.hint, { top: barTop + bar.height + 5, left: barLeft + METER_BALL * bar.width + 26, width: bar.width * (1 - METER_BALL) - 26 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} testID="hud-hint">
              {model.hint}
            </Text>
          ) : null}
        </>
      ) : null}

      {aiming ? (
        <>
          <View style={[styles.column, { left: insets.left + edge, bottom: base, width: column }]} pointerEvents="box-none">
            <View style={styles.stepper}>
              <Tap label="Shorter club" testID="club-shorter" disabled={!model.canShorter} onPress={() => onClub(false)} style={[styles.step, narrow && styles.stepNarrow]}>
                <Text style={styles.stepMark}>−</Text>
              </Tap>
              <View style={styles.clubName} accessibilityLabel={model.club}>
                <Text style={styles.clubId} numberOfLines={1} testID="hud-club">
                  {model.clubId}
                </Text>
                {narrow ? null : (
                  <Text style={styles.clubFull} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {model.club}
                  </Text>
                )}
              </View>
              <Tap label="Longer club" testID="club-longer" disabled={!model.canLonger} onPress={() => onClub(true)} style={[styles.step, narrow && styles.stepNarrow]}>
                <Text style={styles.stepMark}>+</Text>
              </Tap>
            </View>
            <View style={styles.pair}>
              <Tap label={`Shot: ${model.types.find((type) => type.id === model.type)?.name ?? ''}`} testID="shot-type" disabled={model.types.length < 2} onPress={onType} style={styles.small}>
                <Text style={styles.smallNote}>SHOT</Text>
                <Text style={[styles.smallLabel, narrow && styles.smallLabelNarrow]} numberOfLines={1}>
                  {model.types.find((type) => type.id === model.type)?.name ?? ''}
                </Text>
              </Tap>
              <Tap label={`Shape: ${model.shape === null ? 'none' : SHAPES[Math.round(model.shape) + 1]}`} testID="shot-shape" disabled={model.shape === null} onPress={onShape} style={styles.small}>
                <Text style={styles.smallNote}>SHAPE</Text>
                <Text style={[styles.smallLabel, narrow && styles.smallLabelNarrow]} numberOfLines={1}>
                  {model.shape === null ? '–' : SHAPES[Math.round(model.shape) + 1]}
                </Text>
              </Tap>
            </View>
          </View>
          <View style={[styles.column, { right: insets.right + edge, bottom: base, width: column }]} pointerEvents="box-none">
            <Tap label={model.angle === 'above' ? 'View from behind the ball' : 'View from above'} testID="view" onPress={onAngle} style={styles.side}>
              <Text style={styles.sideLabel}>{model.angle === 'above' ? 'Ball view' : 'Hole map'}</Text>
            </Tap>
            <Tap label="Ask the caddie" testID="caddie" disabled={!model.changed} onPress={onCaddie} style={[styles.side, model.changed && styles.sideOn]}>
              <Text style={[styles.sideLabel, model.changed && styles.sideLabelOn]}>Caddie</Text>
            </Tap>
          </View>
        </>
      ) : null}

      {aiming || swinging ? (
        <Tap
          label="Swing"
          testID="swing"
          onDown={onSwing}
          style={[styles.swing, { left: insets.left + room / 2 - SWING_SIZE / 2, bottom: base + 4 }]}
          pressedStyle={styles.swingPressed}
        >
          <Text style={styles.swingLabel}>{aiming ? (putt ? 'PUTT' : 'SWING') : 'TAP'}</Text>
          <Text style={styles.swingNote}>{aiming ? 'tap to start' : 'anywhere'}</Text>
        </Tap>
      ) : null}

      {model.swing ? <Verdict key={`${model.stroke}-${model.swing.title}`} title={model.swing.title} detail={model.swing.detail} tone={model.swing.tone} top={insets.top + height * 0.2} /> : null}
      {model.going ? (
        <Text style={[styles.going, { bottom: base + 20 }]} testID="hud-going">
          {model.going}
        </Text>
      ) : null}
      {model.result ? (
        <View style={[styles.result, { bottom: base + 34 }]} pointerEvents="none">
          <Text style={[styles.resultTitle, model.result.tone < -0.5 && styles.bad, model.result.tone > 0.7 && styles.good]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} testID="hud-result">
            {model.result.title}
          </Text>
          {model.result.detail ? <Text style={styles.resultDetail}>{model.result.detail}</Text> : null}
        </View>
      ) : null}

      {/* While the club is on its way, a tap anywhere is a tap on the meter. */}
      {swinging ? <View testID="swing-anywhere" style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onTouchStart={onSwing} /> : null}
    </View>
  );
}

export const Hud = memo(HudPanels);

const styles = StyleSheet.create({
  top: { position: 'absolute', flexDirection: 'row', alignItems: 'center', backgroundColor: PANEL, borderRadius: 14, borderWidth: 1, borderColor: EDGE, paddingRight: 12, minHeight: 48 },
  badge: { width: 50, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER, borderTopLeftRadius: 13, borderBottomLeftRadius: 13 },
  badgeNote: { color: INK, fontSize: 9, fontWeight: '800', letterSpacing: 1, opacity: 0.7 },
  badgeNumber: { color: INK, fontSize: 22, fontWeight: '800', marginTop: -3 },
  topWords: { paddingLeft: 10, paddingVertical: 6 },
  topLine: { color: PAPER, fontSize: 14, fontWeight: '700' },
  topSub: { color: MUTED, fontSize: 12, fontWeight: '600', marginTop: 1 },
  burger: { marginLeft: 12, gap: 3 },
  burgerLine: { width: 14, height: 2, borderRadius: 1, backgroundColor: MUTED },
  wind: { position: 'absolute', width: 74, alignItems: 'center', backgroundColor: PANEL_LIGHT, borderRadius: 14, borderWidth: 1, borderColor: EDGE, paddingVertical: 8 },
  arrow: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  arrowHead: { width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: PAPER },
  arrowShaft: { width: 3, height: 15, backgroundColor: PAPER, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  windSpeed: { color: PAPER, fontSize: 14, fontWeight: '800', marginTop: 3 },
  windNote: { color: MUTED, fontSize: 8.5, fontWeight: '800', letterSpacing: 0.8, marginTop: 1 },
  info: { position: 'absolute', alignItems: 'center' },
  infoLine: { color: PAPER, fontSize: 15, fontWeight: '600', textShadowColor: 'rgba(0, 0, 0, 0.75)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  markNote: { color: GOLD, fontSize: 13, fontWeight: '700', marginTop: 1, textShadowColor: 'rgba(0, 0, 0, 0.8)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  strong: { color: PAPER, fontWeight: '800' },
  bad: { color: '#FFB36B', fontWeight: '800' },
  good: { color: GOLD },
  tip: { color: PAPER, opacity: 0.92, fontSize: 13, fontWeight: '500', fontStyle: 'italic', textAlign: 'center', marginTop: 3, textShadowColor: 'rgba(0, 0, 0, 0.8)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  carry: { position: 'absolute', width: 100, textAlign: 'center', color: GOLD, fontSize: 15, fontWeight: '800', textShadowColor: 'rgba(0, 0, 0, 0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  under: { position: 'absolute', width: 80, textAlign: 'center', color: PAPER, opacity: 0.85, fontSize: 9, fontWeight: '800', letterSpacing: 1, textShadowColor: 'rgba(0, 0, 0, 0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  hint: { position: 'absolute', color: PAPER, fontSize: 12, fontWeight: '700', textAlign: 'right', textShadowColor: 'rgba(0, 0, 0, 0.85)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  column: { position: 'absolute', gap: 6 },
  stepper: { flexDirection: 'row', alignItems: 'stretch', height: 48, backgroundColor: PANEL, borderRadius: 13, borderWidth: 1, borderColor: EDGE, overflow: 'hidden' },
  step: { width: 34, alignItems: 'center', justifyContent: 'center' },
  stepNarrow: { width: 30 },
  stepMark: { color: PAPER, fontSize: 22, fontWeight: '700', marginTop: -2 },
  clubName: { flex: 1, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderRightWidth: 1, borderColor: EDGE },
  clubId: { color: PAPER, fontSize: 19, fontWeight: '800' },
  clubFull: { color: MUTED, fontSize: 9.5, fontWeight: '700', marginTop: -1 },
  pair: { flexDirection: 'row', gap: 6 },
  small: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: PANEL, borderRadius: 12, borderWidth: 1, borderColor: EDGE },
  smallNote: { color: FAINT, fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  smallLabel: { color: PAPER, fontSize: 12.5, fontWeight: '700' },
  smallLabelNarrow: { fontSize: 11 },
  side: { height: 45, alignItems: 'center', justifyContent: 'center', backgroundColor: PANEL, borderRadius: 13, borderWidth: 1, borderColor: EDGE },
  sideOn: { borderColor: GOLD },
  sideLabel: { color: PAPER, fontSize: 14, fontWeight: '700' },
  sideLabelOn: { color: GOLD },
  swing: { position: 'absolute', width: SWING_SIZE, height: SWING_SIZE, borderRadius: SWING_SIZE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD, borderWidth: 4, borderColor: PAPER, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  swingPressed: { backgroundColor: '#E0AE22', transform: [{ scale: 0.95 }] },
  swingLabel: { color: INK, fontSize: 19, fontWeight: '900', letterSpacing: 0.6 },
  swingNote: { color: INK, opacity: 0.7, fontSize: 9.5, fontWeight: '700', marginTop: -1 },
  verdict: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  verdictTitle: { fontSize: 40, fontWeight: '900', letterSpacing: 1, textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  verdictDetail: { color: PAPER, fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 2, textShadowColor: 'rgba(0, 0, 0, 0.8)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  going: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: PAPER, fontSize: 34, fontWeight: '800', textShadowColor: 'rgba(0, 0, 0, 0.65)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  result: { position: 'absolute', alignSelf: 'center', left: 24, right: 24, alignItems: 'center', backgroundColor: PANEL, borderRadius: 16, borderWidth: 1, borderColor: EDGE, paddingVertical: 12, paddingHorizontal: 16 },
  resultTitle: { color: PAPER, fontSize: 26, fontWeight: '800' },
  resultDetail: { color: MUTED, fontSize: 14, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  intro: { position: 'absolute', left: 20, right: 20, alignItems: 'center' },
  introNote: { color: GOLD, fontSize: 15, fontWeight: '800', letterSpacing: 3, textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  introName: { color: PAPER, fontSize: 44, fontWeight: '900', textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  introPar: { color: PAPER, fontSize: 18, fontWeight: '700', textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  skip: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 22, backgroundColor: PANEL, borderWidth: 1, borderColor: EDGE },
  skipLabel: { color: PAPER, fontSize: 15, fontWeight: '700' },
});

void GRASS;
