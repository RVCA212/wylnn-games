/** The game: it opens the mountain, passes the thumbs on to the ride, and shows the panels over it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, PixelRatio, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { onPause, online, storage, useGameLoop, useSafeAreaInsets, type Insets, type LeaderboardRun } from '@wylnn/sdk';
import hello from '../assets/hello.jpg';
import { createSharpness, watchPace } from './render/sharpness';
import { createStage, type Stage } from './render/stage';
import { outfitOf } from './sim/outfits';
import { hudOf, type HudModel } from './sim/hud';
import { bank, diamondsOf, newProfile, readProfile, type Profile, type Result as Outcome } from './sim/profile';
import { again, createShow, enter, shownOf, stepShow, type Show } from './sim/show';
import type { Input } from './sim/rider';
import type { Tally } from './sim/session';
import { createLoops, hum, playCues, playSign } from './sounds';
import { Gear } from './ui/Gear';
import { Hud } from './ui/Hud';
import { Icon } from './ui/parts';
import { createPads, dropPads, placePads, readPads, touchPads, type Finger } from './ui/pads';
import { Pause } from './ui/Pause';
import { Ranks } from './ui/Ranks';
import { Result } from './ui/Result';
import { Settings, type Setting } from './ui/Settings';
import { COLORS, LOUD } from './ui/theme';
import { Title, type Sheet } from './ui/Title';
import { RUNS, runOf, type RunPlan } from './world/runs';
import { sceneryOf } from './worlds';

/** Save data key of what the game remembers about the player. */
const PROFILE_KEY = 'profile';
/** Milliseconds until a white veil is over the picture, and until it is gone again. */
const VEIL_IN = 150;
const VEIL_OUT = 380;

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context) : null;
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
  const [run, setRun] = useState<RunPlan>(() => runOf(profile.run));
  /** The world of the chosen run is on the stage. */
  const [ready, setReady] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [hud, setHud] = useState<HudModel | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [place, setPlace] = useState<number | null>(null);
  /** The profile is one object that changes in place. This number goes up when it does, and the panels are drawn again. */
  const [version, setVersion] = useState(0);
  const [veil] = useState(() => new Animated.Value(0));

  const held = useRef({
    show: null as Show | null,
    input: { steer: 0, flip: false, slideX: 0, slideY: 0 } as Input,
    loops: createLoops(),
    hud: '',
    sharpness: createSharpness(PixelRatio.get()),
    /** The run that is wanted on the stage. Only one is loaded at a time, and only the last one that was asked for. */
    wanted: run,
    loading: Promise.resolve(),
    /** The share of the picture that the panel covers from below. */
    covered: 0.4,
    /** This ride on the list of all players. */
    entry: null as Promise<LeaderboardRun | null> | null,
    busy: false,
    /** The veil is closed, and the next world is being built behind it: no time goes into pictures that nobody sees. */
    hidden: false,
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

  /** Puts the world of the wanted run on the stage. */
  const bring = useCallback(
    async (progress?: (done: number) => void) => {
      const now = held.current;
      const plan = now.wanted;
      const picture = stage.current;
      if (!picture) return;
      const scenery = await sceneryOf(plan);
      if (now.wanted !== plan || stage.current !== picture) return;
      await picture.load(scenery, progress);
      if (stage.current !== picture) return;
      now.show = createShow(scenery.place, profile, now.covered);
      now.show.signs.length = 0;
      if (now.wanted === plan) setReady(true);
    },
    [profile],
  );

  useEffect(() => {
    let closed = false;
    const opening = openStage(canvas.current!).catch((error: unknown) => {
      console.error(error);
      return null;
    });
    void opening.then(async (opened) => {
      if (closed) return;
      stage.current = opened;
      if (!opened) return setPhase('no3d');
      setLoading(0.3);
      opened.wear(outfitOf(profile));
      try {
        await bring((done) => {
          if (!closed) setLoading(0.3 + 0.7 * done);
        });
      } catch (error) {
        console.error(error);
        if (!closed) setPhase('no3d');
        return;
      }
      if (!closed) setPhase('title');
    });
    return () => {
      closed = true;
      stage.current = null;
      void opening.then((opened) => opened?.dispose());
    };
  }, [bring, canvas, profile]);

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
    const outcome = bank(profile, run.id, session.tally, session.score);
    save();
    setPlace(null);
    // Without a connection the game is the same, so nothing that goes wrong here stops it.
    if (session.score > 0) {
      const { entry } = now;
      entry
        ?.then((ride) => ride?.submit({ score: session.score, run: run.id }))
        .then((answer) => {
          if (now.entry === entry) setPlace(answer?.boards.best?.rank ?? null);
        }, console.warn);
    }
    cover(true);
    void later(VEIL_IN + 30).then(() => {
      enter(show, 'result');
      setEnding({ outcome, tally: session.tally });
      setPhase('result');
      setHud(null);
      cover(false);
    });
  }, [cover, profile, run, save]);

  useGameLoop(
    (dt) => {
      const now = held.current;
      const picture = stage.current;
      const { show } = now;
      if (!picture || !show || now.hidden) return;
      if (watchPace(now.sharpness, dt)) picture.resize(width, height, now.sharpness.pixels);
      if (phase === 'pause') {
        picture.draw({ ...shownOf(show), passed: 0 }, 0, null);
        return;
      }
      readPads(pads, dt, now.input);
      stepShow(show, now.input, dt);
      const { session } = show;
      if (session.cues.length > 0) {
        for (const cue of session.cues) {
          if (cue === 'land' || cue === 'heavy' || cue === 'fall' || cue === 'tree') picture.burst(session.pose, cue === 'land' ? Math.min(1, session.rider.hit / 9) : cue === 'heavy' ? 1.3 : 1.6);
        }
        if (phase === 'ride') playCues(session, profile.sound);
        else session.cues.length = 0;
      }
      for (const sign of show.signs) {
        if (sign === 'cut') picture.cut();
        else if (sign === 'beep') playSign('beep', profile.sound);
        else finish();
      }
      show.signs.length = 0;
      hum(now.loops, profile.sound && phase === 'ride' ? session : null);
      picture.draw(shownOf(show), dt, show.controls > 0 ? { pads, shown: show.controls, gauges: { charge: session.rider.mode === 'ride' ? Math.min(1, session.rider.press / 0.55) : 0, turned: session.rider.flight?.flip ?? 0, grab: (session.rider.flight?.held ?? 0) > 0.5 } } : null);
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

  /** Another run on the card: its world comes from behind a white veil. */
  const change = useCallback(
    (next: RunPlan) => {
      const now = held.current;
      now.wanted = next;
      setRun(next);
      setReady(false);
      cover(true);
      if (next.opens <= diamondsOf(profile)) profile.run = next.id;
      now.loading = now.loading
        .then(() => later(VEIL_IN + 60))
        .then(async () => {
          if (now.wanted !== next) return;
          now.hidden = true;
          await bring().finally(() => {
            now.hidden = false;
          });
        })
        .then(() => later(60))
        .then(
          () => {
            if (now.wanted === next) cover(false);
          },
          (error: unknown) => {
            console.error(error);
            cover(false);
          },
        );
    },
    [bring, cover, profile],
  );
  const turn = useCallback(
    (way: -1 | 1) => {
      const next = RUNS[RUNS.indexOf(held.current.wanted) + way];
      if (!next) return;
      sign();
      change(next);
    },
    [change, sign],
  );

  /** To the gate and down. `fresh`: the rider of the last ride is still on the screen. */
  const ride = useCallback(
    async (fresh: boolean) => {
      const now = held.current;
      const { show } = now;
      if (!show || now.busy) return;
      now.busy = true;
      sign();
      // After the first ride, new players can choose a name for the list. The game asks once; later the list has a button for it.
      if (profile.rides > 0 && !profile.asked) {
        profile.asked = true;
        await online.leaderboards.join().catch(console.warn);
      }
      now.entry = online.leaderboards.start();
      now.entry.catch(console.warn);
      if (fresh) {
        cover(true);
        await later(VEIL_IN + 30);
        again(show, profile);
        stage.current?.cut();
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
  const start = useCallback(() => void ride(false), [ride]);
  const restart = useCallback(() => void ride(true), [ride]);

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

  /** Back to the card, with the rider at the gate. */
  const toRuns = useCallback(
    async (next: RunPlan = held.current.wanted) => {
      const now = held.current;
      const { show } = now;
      if (!show || now.busy) return;
      sign();
      save();
      hum(now.loops, null);
      if (next !== now.wanted) {
        setPhase('title');
        setEnding(null);
        change(next);
        return;
      }
      now.busy = true;
      cover(true);
      await later(VEIL_IN + 30);
      again(show, profile);
      enter(show, 'title');
      show.from = null;
      stage.current?.cut();
      setEnding(null);
      setPhase('title');
      cover(false);
      now.busy = false;
    },
    [change, cover, profile, save, sign],
  );
  const next = RUNS[RUNS.indexOf(run) + 1];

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
    (kind: 'jacket' | 'board', id: string) => {
      profile[kind] = id;
      stage.current?.wear(outfitOf(profile));
      setVersion((current) => current + 1);
      sign();
    },
    [profile, sign],
  );
  const stand = useCallback(
    (stance: 1 | -1) => {
      profile.stance = stance;
      if (held.current.show) held.current.show.stance = stance;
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
        testID="mountain"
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
      {phase === 'title' && sheet === null ? <Title insets={insets} profile={profile} version={version} run={run} ready={ready} onRun={turn} onStart={start} onSheet={openSheet} onCover={measure} /> : null}
      {phase === 'title' && sheet === 'gear' ? <Gear insets={insets} profile={profile} onWear={wear} onStance={stand} onClose={closeSheet} onCover={measure} /> : null}
      {phase === 'title' && sheet === 'settings' ? <Settings insets={insets} profile={profile} onSetting={set} onClose={closeSheet} /> : null}
      {phase === 'title' && sheet === 'ranks' ? <Ranks insets={insets} height={height} first={run} onClose={closeSheet} /> : null}
      {phase === 'pause' ? <Pause insets={insets} run={run.name} onResume={resume} onAgain={restart} onRuns={() => void toRuns()} /> : null}
      {phase === 'result' && ending ? (
        <Result
          insets={insets}
          width={width}
          run={run}
          outcome={ending.outcome}
          tally={ending.tally}
          place={place}
          hasNext={next !== undefined && next.opens <= diamondsOf(profile)}
          jump={held.current.show?.replay?.tape.title ?? ''}
          onAgain={restart}
          onNext={() => void toRuns(next)}
          onRuns={() => void toRuns()}
          onStar={star}
          onCover={measure}
        />
      ) : null}
      {phase === 'loading' || phase === 'no3d' ? <Hello insets={insets} done={phase === 'loading' ? loading : null} /> : null}
    </View>
  );
}

/** A picture of the mountain while the real one is on its way. */
function Hello({ insets, done }: { insets: Insets; /** 0 to 1. `null` when this phone cannot show the mountain. */ done: number | null }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.hello]}>
      <Image source={hello} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
      <View style={[styles.helloName, { top: insets.top + 6, left: insets.left + 18 }]}>
        <Icon name="peaks" size={40} color={COLORS.yellow} />
        <Text style={[LOUD, styles.helloTitle]}>ALPENGLOW</Text>
      </View>
      <View style={[styles.helloFoot, { bottom: insets.bottom + 40 }]}>
        {done === null ? (
          <Text style={styles.helloText}>Alpenglow needs a phone that can draw in 3D with WebGPU, and this one cannot.</Text>
        ) : (
          <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel="Loading">
            <View style={[styles.barDone, { width: `${Math.round(done * 100)}%` }]} />
          </View>
        )}
      </View>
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
  screen: { flex: 1, backgroundColor: '#9fc3e2' },
  veil: { backgroundColor: '#f4f8fd' },
  hello: { backgroundColor: '#9fc3e2' },
  helloName: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8 },
  helloTitle: { fontSize: 35, lineHeight: 42, letterSpacing: -0.5, textShadowColor: 'rgba(12, 22, 54, 0.45)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  helloFoot: { position: 'absolute', left: 32, right: 32, alignItems: 'center' },
  helloText: { color: COLORS.navy, fontSize: 18, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  bar: { width: '100%', maxWidth: 320, height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: 'rgba(23, 29, 54, 0.35)' },
  barDone: { height: 10, borderRadius: 5, backgroundColor: COLORS.yellow },
});
