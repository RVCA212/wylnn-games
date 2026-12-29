/** The game: it opens the park, passes the thumbs on to the ride, and shows the menu over it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { onPause, readAsset, storage, useGameLoop, useSafeAreaInsets, type Insets } from '@wylnn/sdk';
import posesFile from '../assets/poses.glb';
import { newProfile, readProfile, type Profile } from './profile';
import type { ViewName } from './render/camera';
import { createDirector, snowOf, type Director, type Scene } from './render/director';
import { outfitOf } from './render/outfits';
import { createSharpness, watchPace } from './render/sharpness';
import { createStage, type MoodId, type Stage } from './render/stage';
import { createRun, hudOf, learnPoses, spotOf, start, step, type Hud as HudModel, type PoseNotes, type Run } from './ride/run';
import { Pads, type Finger } from './ride/thumbs';
import { click, createLoops, hum, playCues } from './sounds';
import { Hello } from './ui/Hello';
import { Hud, type Buttons } from './ui/Hud';
import { Menu, type Tab } from './ui/Menu';
import { COLORS } from './ui/theme';
import { unpackNumbers } from './world/pack';

/** Save data key of what the game remembers about the player. */
const PROFILE_KEY = 'profile';

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef, profile: Profile, progress: (done: number) => void): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context, { mood: profile.mood, outfit: outfitOf(profile.outfit) }, progress) : null;
}

type Phase = 'loading' | 'no3d' | 'menu' | 'ride';

interface PlayProps {
  profile: Profile;
  width: number;
  height: number;
  insets: Insets;
}

function Play({ profile, width, height, insets }: PlayProps) {
  const canvas = useCanvasRef();
  const stage = useRef<Stage | null>(null);
  const pads = useMemo(() => new Pads(), []);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loading, setLoading] = useState(0.02);
  /** The first picture is still over the park. */
  const [hello, setHello] = useState(true);
  const [tab, setTab] = useState<Tab>('ride');
  /** A ride waits under the menu. */
  const [started, setStarted] = useState(false);
  const [hud, setHud] = useState<HudModel | null>(null);
  const [buttons, setButtons] = useState<Buttons | null>(null);
  /** The profile is one object that changes in place. This number goes up when it does, and the menu is drawn again. */
  const [version, setVersion] = useState(0);
  const held = useRef({ run: null as Run | null, director: null as Director | null, loops: createLoops(), hud: '', buttons: '', sharpness: createSharpness(PixelRatio.get()), wasRail: false, drag: null as { x: number; y: number } | null });
  const wide = Math.min(insets.left + 470, width * 0.56);

  // ---- Saving

  const save = useCallback(() => {
    const { run } = held.current;
    if (run) profile.lessons = run.coach.step;
    storage.set(PROFILE_KEY, profile).catch(() => {
      // The game goes on; the next save may work.
    });
  }, [profile]);

  const quiet = useCallback(() => hum(held.current.loops, null), []);
  // No sound is left behind when the game goes away.
  useEffect(() => quiet, [quiet]);

  const openMenu = useCallback(() => {
    pads.drop();
    pads.taps.length = 0;
    quiet();
    setTab('ride');
    setPhase('menu');
    save();
  }, [pads, quiet, save]);
  // The thumbs are gone from the glass when the player comes back.
  useEffect(
    () =>
      onPause(() => {
        if (phase === 'ride') openMenu();
        else save();
      }),
    [openMenu, phase, save],
  );

  // ---- The stage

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
        const run = createRun({ best: profile.best, step: profile.lessons, spot: profile.spot });
        learnPoses(run, unpackNumbers<PoseNotes>(await readAsset(posesFile)));
        if (closed) return;
        const director = createDirector(opened.eye);
        director.view(profile.view);
        director.face(2.5, 3.7);
        Object.assign(held.current, { run, director });
        stage.current = opened;
        setPhase('menu');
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
  const { top, right, bottom, left } = insets;
  useEffect(() => pads.place(width, height, { top, right, bottom, left }), [pads, width, height, top, right, bottom, left]);

  // ---- One picture after the other

  const restart = useCallback(
    (name?: string) => {
      const { run, director } = held.current;
      if (!run) return;
      start(run, name === undefined ? undefined : spotOf(name));
      stage.current?.marks.clear();
      director?.cut();
    },
    [],
  );

  useGameLoop(
    (dt) => {
      const now = held.current;
      const picture = stage.current;
      const { run, director } = now;
      if (!picture || !run || !director) return;
      if (watchPace(now.sharpness, dt)) picture.resize(width, height, now.sharpness.pixels);
      const riding = phase === 'ride';
      let passed = 0;
      if (riding) {
        for (const tap of pads.taps.splice(0)) {
          if (tap === 'menu') return openMenu();
          pads.drop();
          restart();
        }
        const { best } = run;
        passed = step(run, pads, dt, profile.inverted);
        if (run.best > best) {
          profile.best = run.best;
          profile.bestName = run.call?.title ?? '';
          save();
        }
        for (const { type, strength } of run.cues) {
          if (type === 'land') director.bump(strength * 0.9);
          else if (type === 'crash') director.bump(1.2);
        }
        playCues(run.cues, profile.sound);
        hum(now.loops, profile.sound ? run.effects : null);
      }
      const scene: Scene = riding ? 'ride' : started && tab !== 'outfit' ? 'still' : 'round';
      director.look(run, scene, dt, riding ? 0 : wide / width);
      picture.draw({ S: run.S, effects: run.effects, passed, snow: snowOf(run), pads: riding ? pads : null, twist: run.sim.ctrl.twist ?? 0, fold: run.sim.ctrl.fold ?? 0 }, dt);
      if (!riding) return;
      const model = hudOf(run);
      if (model.key !== now.hud) {
        now.hud = model.key;
        setHud(model);
      }
      const { pressed } = pads;
      const [holdsL, holdsR] = run.effects.grabs;
      const inAir = !run.effects.ground && run.effects.air > 0.1;
      const [freeL, freeR] = [pads.left.free, pads.right.free];
      const key = `${freeL}${freeR}${pressed.pop}${pressed.brake}${pressed.handL}${pressed.handR}${holdsL}${holdsR}${inAir}`;
      if (key !== now.buttons) {
        now.buttons = key;
        setButtons({ pressed: { ...pressed }, holdsL, holdsR, inAir, freeL, freeR });
      }
    },
    phase === 'menu' || phase === 'ride',
  );

  // ---- Fingers on the picture

  const touch = useCallback(
    (event: GestureResponderEvent, ends: boolean) => {
      const { nativeEvent: native } = event;
      const fingerOf = (entry: { identifier: string | number; pageX: number; pageY: number; timestamp: number }): Finger => ({ id: Number(entry.identifier), x: entry.pageX, y: entry.pageY, t: entry.timestamp / 1000 });
      if (phase === 'ride') {
        const gone = ends ? native.changedTouches.map(fingerOf) : [];
        const { run } = held.current;
        const fallen = !!run && run.sim.ctrl.crashed && run.sim.ctrl.crashT > 0.5;
        // A finger that has let go is still on the list of some phones.
        pads.touch(native.touches.map(fingerOf).filter(({ id }) => !gone.some((finger) => finger.id === id)), gone, fallen);
        return;
      }
      // In the menu one finger turns the skier round.
      const now = held.current;
      const { pageX: x, pageY: y } = native;
      if (now.drag && !ends) now.director?.drag(x - now.drag.x, y - now.drag.y);
      now.drag = ends ? null : { x, y };
    },
    [pads, phase],
  );

  // ---- Buttons

  const change = useCallback(
    (what: Partial<Profile>) => {
      Object.assign(profile, what);
      setVersion((current) => current + 1);
      click(profile.sound);
      save();
    },
    [profile, save],
  );
  const ride = useCallback(() => {
    click(profile.sound);
    const now = held.current;
    if (!started) restart(profile.spot);
    pads.drop();
    pads.taps.length = 0;
    now.hud = '';
    now.buttons = '';
    if (now.run) setHud(hudOf(now.run));
    setButtons({ pressed: { ...pads.pressed }, holdsL: false, holdsR: false, inAir: false, freeL: true, freeR: true });
    now.director?.cut();
    setStarted(true);
    setPhase('ride');
  }, [pads, profile, restart, started]);
  const spot = useCallback(
    (name: string) => {
      change({ spot: name });
      restart(name);
      if (started) ride();
    },
    [change, restart, ride, started],
  );
  const light = useCallback(
    (mood: MoodId) => {
      change({ mood });
      stage.current?.light(mood).catch(console.warn);
    },
    [change],
  );
  const view = useCallback(
    (name: ViewName) => {
      change({ view: name });
      held.current.director?.view(name);
    },
    [change],
  );
  const wear = useCallback(
    (outfit: string) => {
      change({ outfit });
      stage.current?.wear(outfitOf(outfit));
    },
    [change],
  );
  const turn = useCallback((which: 'sound' | 'inverted') => change({ [which]: !profile[which] }), [change, profile]);
  const lessons = useCallback(() => {
    const { run } = held.current;
    if (run) run.coach = { step: 0, turned: 0 };
    change({ lessons: 0 });
  }, [change]);
  const openTab = useCallback(
    (next: Tab) => {
      click(profile.sound);
      setTab(next);
    },
    [profile],
  );
  const helloGone = useCallback(() => setHello(false), []);

  const ready = phase === 'menu' || phase === 'ride';
  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="park"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => ready}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => touch(event, false)}
        onResponderStart={(event) => touch(event, false)}
        onResponderMove={(event) => touch(event, false)}
        onResponderEnd={(event) => touch(event, true)}
        onResponderTerminate={() => pads.drop()}
      >
        <Canvas ref={canvas} style={StyleSheet.absoluteFill} pointerEvents="none" />
      </View>
      {phase === 'ride' && hud && buttons ? <Hud model={hud} buttons={buttons} pads={pads} insets={insets} width={width} /> : null}
      {phase === 'menu' ? <Menu insets={insets} wide={wide} profile={profile} version={version} started={started} tab={tab} onTab={openTab} onRide={ride} onSpot={spot} onLight={light} onView={view} onOutfit={wear} onSwitch={turn} onLessons={lessons} /> : null}
      {hello ? <Hello done={phase === 'no3d' ? null : ready ? 1 : loading} over={ready} height={height} onGone={helloGone} /> : null}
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

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: COLORS.ink } });
