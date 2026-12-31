/** The game: it opens the park, passes the thumbs on to the ride, and shows the panels over it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { onPause, readAsset, storage, useGameLoop, useSafeAreaInsets, type Insets } from '@wylnn/sdk';
import posesFile from '../assets/poses.glb';
import { outfitOf } from './render/outfits';
import { createSharpness, watchPace } from './render/sharpness';
import { createStage, type Stage } from './render/stage';
import { noEffects, readEffects } from './sim/effects';
import { RIDES, rideOf, type Ride } from './sim/goals';
import { createGround, heightAt } from './sim/ground';
import { hudOf, type HudModel } from './sim/hud';
import { bank, newProfile, readProfile, type Profile, type Result as Outcome } from './sim/profile';
import type { Input } from './sim/rider';
import type { Tally } from './sim/session';
import { IDLE, again, createShow, enter, stepShow, type Show } from './sim/show';
import { createTumble, type PoseNotes } from './sim/tumble';
import type { View as Look } from './sim/views';
import { createLoops, hum, playCues, playSign } from './sounds';
import { Gear } from './ui/Gear';
import { Hello } from './ui/Hello';
import { Hud } from './ui/Hud';
import { createPads, dropPads, placePads, readPads, touchPads, type Finger } from './ui/pads';
import { Pause } from './ui/Pause';
import { Result } from './ui/Result';
import { Settings, type Setting } from './ui/Settings';
import { COLORS } from './ui/theme';
import { Title, type Sheet } from './ui/Title';
import { unpackNumbers } from './world/pack';

/** Save data key of what the game remembers about the player. */
const PROFILE_KEY = 'profile';
/** Milliseconds until a white veil is over the picture, and until it is gone again. */
const VEIL_IN = 150;
const VEIL_OUT = 380;

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef, profile: Profile, progress: (done: number) => void): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context, { mood: profile.mood, outfit: outfitOf(profile.outfit) }, progress) : null;
}

/** Puts the eye of the picture where the show has it. There y is up, and the park goes down along -z. */
function lookFrom({ eye }: Stage, { x, y, z, yaw, pitch, roll, fov }: Look): void {
  eye.position.set(x, z, -y);
  eye.rotation.set(pitch, -yaw, -roll, 'YXZ');
  if (Math.abs(eye.fov - fov) < 0.01) return;
  eye.fov = fov;
  eye.updateProjectionMatrix();
}

type Phase = 'loading' | 'no3d' | 'title' | 'ride' | 'pause' | 'result';

/** What the panel at the end shows. */
interface Ending {
  outcome: Outcome;
  tally: Tally;
}

interface PlayProps {
  profile: Profile;
  width: number;
  height: number;
  insets: Insets;
}

function Play({ profile, width, height, insets }: PlayProps) {
  const canvas = useCanvasRef();
  const stage = useRef<Stage | null>(null);
  const pads = useMemo(createPads, []);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loading, setLoading] = useState(0);
  /** The first picture is still over the park. */
  const [hello, setHello] = useState(true);
  const [ride, setRide] = useState<Ride>(() => rideOf(profile.mood));
  /** The light of the chosen ride is on the park. */
  const [ready, setReady] = useState(true);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [hud, setHud] = useState<HudModel | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  /** The profile is one object that changes in place. This number goes up when it does, and the panels are drawn again. */
  const [version, setVersion] = useState(0);
  const [veil] = useState(() => new Animated.Value(0));

  const held = useRef({
    show: null as Show | null,
    input: { steer: 0, hold: false, slideX: 0, slideY: 0 } as Input,
    loops: createLoops(),
    hud: '',
    sharpness: createSharpness(PixelRatio.get()),
    effects: noEffects(),
    /** The ride that is wanted. Only the last one that was asked for comes. */
    wanted: ride,
    /** The share of the picture that the panel covers from below. */
    covered: 0.4,
    busy: false,
  });

  // ---- Saving

  const save = useCallback(() => {
    const { show } = held.current;
    if (show) profile.lessons = [...show.coach.known];
    storage.set(PROFILE_KEY, profile).catch(() => {
      // The game goes on; the next save may work.
    });
  }, [profile]);
  useEffect(() => onPause(save), [save]);
  // No sound is left behind when the game goes away.
  useEffect(() => {
    const now = held.current;
    return () => hum(now.loops, null);
  }, []);

  // ---- The stage

  const cover = useCallback(
    (on: boolean) => {
      Animated.timing(veil, { toValue: on ? 1 : 0, duration: on ? VEIL_IN : VEIL_OUT, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    },
    [veil],
  );

  useEffect(() => {
    let closed = false;
    const progress = (done: number): void => {
      if (!closed) setLoading(done * 0.95);
    };
    const opening = openStage(canvas.current!, profile, progress).catch((error: unknown) => {
      console.error(error);
      return null;
    });
    void opening.then(async (opened) => {
      if (closed) return;
      if (!opened) return setPhase('no3d');
      try {
        const tumble = createTumble(unpackNumbers<PoseNotes>(await readAsset(posesFile)));
        if (closed) return;
        held.current.show = createShow({ ground: createGround(), tumble }, profile, held.current.covered);
        stage.current = opened;
        setLoading(1);
        setPhase('title');
      } catch (error) {
        console.error(error);
        if (!closed) setPhase('no3d');
      }
    });
    return () => {
      closed = true;
      stage.current = null;
      void opening.then((opened) => opened?.dispose());
    };
  }, [canvas, profile]);

  useEffect(() => {
    if (width > 0) stage.current?.resize(width, height, held.current.sharpness.pixels);
  }, [width, height, phase === 'loading']);
  useEffect(() => placePads(pads, width, height, insets.bottom, profile.swapped), [pads, width, height, insets.bottom, profile, version]);

  // ---- One picture after the other

  /** The ride is over. */
  const finish = useCallback(() => {
    const now = held.current;
    const { show } = now;
    if (!show) return;
    const { session } = show;
    const outcome = bank(profile, ride.id, session.tally, session.score);
    save();
    // Not before the camera has them over the panel.
    if (outcome.record) session.cheer = session.after + 0.8;
    enter(show, 'result');
    setEnding({ outcome, tally: session.tally });
    setPhase('result');
    setHud(null);
  }, [profile, ride, save]);

  useGameLoop(
    (dt) => {
      const now = held.current;
      const picture = stage.current;
      const { show } = now;
      if (!picture || !show) return;
      if (watchPace(now.sharpness, dt)) picture.resize(width, height, now.sharpness.pixels);
      const paused = phase === 'pause';
      if (!paused) {
        readPads(pads, dt, now.input);
        stepShow(show, phase === 'ride' ? now.input : IDLE, dt);
      }
      const { session } = show;
      const { rider, cues, body, place } = session;
      if (phase === 'ride') playCues(cues, profile.sound);
      else cues.length = 0;
      for (const sign of show.signs) {
        if (sign === 'beep') playSign('beep', profile.sound);
        else finish();
      }
      show.signs.length = 0;
      const effects = readEffects(session, now.effects);
      hum(now.loops, profile.sound && phase === 'ride' ? effects : null);
      lookFrom(picture, show.view);
      const { flight } = rider;
      const gauges = { charge: flight ? 0 : Math.min(1, rider.press / 0.55), turned: (flight?.over ?? 0) * ((flight?.way ?? 0) < 0 ? -1 : 1), grab: (flight?.held ?? 0) > 0.5 };
      const controls = show.controls > 0 ? { pads, gauges, shown: show.controls } : null;
      picture.draw({ S: body.S, effects, passed: paused ? 0 : session.passed, snow: (x, z) => heightAt(place.ground, x, -z), controls }, paused ? 0 : dt);
      if (phase !== 'ride') return;
      const model = hudOf(session, show.coach.advice);
      if (model.key !== now.hud) {
        now.hud = model.key;
        setHud(model);
      }
    },
    phase === 'title' || phase === 'ride' || phase === 'pause' || phase === 'result',
  );

  const measure = useCallback(
    (high: number) => {
      const now = held.current;
      now.covered = Math.min(0.75, high / Math.max(1, height));
      if (now.show) now.show.covered = now.covered;
    },
    [height],
  );

  // ---- Thumbs

  /** Passes the fingers on the picture to the controls. A finger on a button is on another view, and is left out. */
  const surface = useRef<unknown>(undefined);
  const touch = useCallback(
    (event: GestureResponderEvent, kind: 'grant' | 'change' | 'release') => {
      const native = event.nativeEvent;
      if (kind === 'grant') surface.current = native.touches.find((entry) => entry.identifier === native.identifier)?.target;
      const fingers: Finger[] = [];
      if (kind !== 'release') {
        for (const entry of native.touches) {
          if (surface.current === undefined || entry.target === surface.current) fingers.push({ id: Number(entry.identifier), x: entry.pageX, y: entry.pageY });
        }
      }
      touchPads(pads, fingers);
    },
    [pads],
  );

  // ---- Buttons

  const sign = useCallback(() => playSign('ui', profile.sound), [profile]);
  const star = useCallback(() => playSign('star', profile.sound), [profile]);

  /** Another ride on the card: its light comes from behind a veil. */
  const change = useCallback(
    async (next: Ride) => {
      const now = held.current;
      now.wanted = next;
      profile.mood = next.id;
      setRide(next);
      setReady(false);
      cover(true);
      await Promise.all([stage.current?.light(next.id), later(VEIL_IN + 30)]).catch(console.warn);
      if (now.wanted !== next || !now.show) return;
      again(now.show, profile);
      enter(now.show, 'title');
      now.show.from = null;
      stage.current?.marks.clear();
      setReady(true);
      cover(false);
    },
    [cover, profile],
  );
  const turn = useCallback(
    (way: -1 | 1) => {
      const next = RIDES[RIDES.indexOf(held.current.wanted) + way];
      if (!next) return;
      sign();
      void change(next);
    },
    [change, sign],
  );

  /** To the gate and down. `fresh`: the skier of the last ride is still on the screen. */
  const go = useCallback(
    async (fresh: boolean) => {
      const now = held.current;
      const { show } = now;
      if (!show || now.busy) return;
      now.busy = true;
      sign();
      if (fresh) {
        cover(true);
        await later(VEIL_IN + 30);
        again(show, profile);
        stage.current?.marks.clear();
        cover(false);
      }
      dropPads(pads);
      enter(show, 'drop');
      now.hud = '';
      setHud(hudOf(show.session, null));
      setEnding(null);
      setPhase('ride');
      now.busy = false;
    },
    [cover, pads, profile, sign],
  );
  const start = useCallback(() => void go(false), [go]);
  const restart = useCallback(() => void go(true), [go]);
  const pause = useCallback(() => {
    sign();
    dropPads(pads);
    hum(held.current.loops, null);
    setPhase('pause');
  }, [pads, sign]);
  const resume = useCallback(() => {
    sign();
    setPhase('ride');
  }, [sign]);

  /** Back to the card, with the skier at the gate. */
  const toRides = useCallback(
    async (next: Ride = held.current.wanted) => {
      const now = held.current;
      const { show } = now;
      if (!show || now.busy) return;
      sign();
      save();
      hum(now.loops, null);
      if (next !== now.wanted) {
        setPhase('title');
        setEnding(null);
        await change(next);
        return;
      }
      now.busy = true;
      cover(true);
      await later(VEIL_IN + 30);
      again(show, profile);
      enter(show, 'title');
      show.from = null;
      stage.current?.marks.clear();
      setEnding(null);
      setPhase('title');
      cover(false);
      now.busy = false;
    },
    [change, cover, profile, save, sign],
  );
  const next = RIDES[RIDES.indexOf(ride) + 1];
  const helloGone = useCallback(() => setHello(false), []);

  const openSheet = useCallback(
    (which: Sheet) => {
      sign();
      setSheet(which);
      if (which === 'gear' && held.current.show) enter(held.current.show, 'gear');
    },
    [sign],
  );
  const closeSheet = useCallback(() => {
    sign();
    setSheet(null);
    save();
    const { show } = held.current;
    if (show?.scene === 'gear') enter(show, 'title');
  }, [save, sign]);

  const wear = useCallback(
    (id: string) => {
      profile.outfit = id;
      stage.current?.wear(outfitOf(id));
      setVersion((current) => current + 1);
      sign();
    },
    [profile, sign],
  );
  const set = useCallback(
    (setting: Setting) => {
      profile[setting] = !profile[setting];
      const { show } = held.current;
      if (show) show.session.slowMotion = profile.slowMotion;
      setVersion((current) => current + 1);
      sign();
    },
    [profile, sign],
  );

  const riding = phase === 'ride';
  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="park"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => riding}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => touch(event, 'grant')}
        onResponderStart={(event) => touch(event, 'change')}
        onResponderMove={(event) => touch(event, 'change')}
        onResponderEnd={(event) => touch(event, 'change')}
        onResponderRelease={(event) => touch(event, 'release')}
        onResponderTerminate={() => dropPads(pads)}
      >
        <Canvas ref={canvas} style={StyleSheet.absoluteFill} pointerEvents="none" />
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, { opacity: veil }]} pointerEvents="none" />
      {(riding || phase === 'pause') && hud ? <Hud model={hud} insets={insets} width={width} height={height} floor={pads.restY - pads.dialRadius} swapped={profile.swapped} paused={!riding} onMenu={pause} /> : null}
      {phase === 'title' && sheet === null ? <Title insets={insets} profile={profile} version={version} ride={ride} ready={ready} onRide={turn} onStart={start} onSheet={openSheet} onCover={measure} /> : null}
      {phase === 'title' && sheet === 'gear' ? <Gear insets={insets} profile={profile} onWear={wear} onClose={closeSheet} onCover={measure} /> : null}
      {phase === 'title' && sheet === 'settings' ? <Settings insets={insets} profile={profile} onSetting={set} onClose={closeSheet} /> : null}
      {phase === 'pause' ? <Pause insets={insets} ride={ride.name} onResume={resume} onAgain={restart} onRides={() => void toRides()} /> : null}
      {phase === 'result' && ending ? (
        <Result
          insets={insets}
          width={width}
          ride={ride}
          outcome={ending.outcome}
          tally={ending.tally}
          hasNext={next !== undefined}
          onAgain={restart}
          onNext={() => void toRides(next)}
          onRides={() => void toRides()}
          onStar={star}
          onCover={measure}
        />
      ) : null}
      {hello ? <Hello width={width} done={phase === 'no3d' ? null : loading} over={phase !== 'loading' && phase !== 'no3d'} onGone={helloGone} /> : null}
    </View>
  );
}

export function Game() {
  // The size of the game's own view. The window is only a first guess.
  const window = useWindowDimensions();
  const [laidOut, setLaidOut] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = laidOut ?? window;
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setLaidOut((current) => (current && current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight }));
  }, []);
  const insets = useSafeAreaInsets();

  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    let cancelled = false;
    storage.get(PROFILE_KEY).then(
      (saved) => {
        if (!cancelled) setProfile(readProfile(saved));
      },
      () => {
        // Save data that cannot be read is treated as no save data.
        if (!cancelled) setProfile(newProfile());
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={styles.screen} onLayout={measure}>
      {profile ? <Play profile={profile} width={width} height={height} insets={insets} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.ink },
  veil: { backgroundColor: COLORS.white },
});
