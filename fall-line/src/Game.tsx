/** The game: it opens the mountain, passes the thumbs on to the ride, and shows the panels over it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { onPause, online, storage, useGameLoop, useSafeAreaInsets, type Insets, type LeaderboardRun } from '@wylnn/sdk';
import type { DashPlace } from './render/dash';
import { createSharpness, watchPace } from './render/sharpness';
import { createStage, type Stage } from './render/stage';
import { feelCue } from './sim/camera';
import { GO, createHud, dialsOf, noteNow, tell, type Note } from './sim/hud';
import { NAMES, bank, newProfile, readProfile, restore, type Outcome, type Profile } from './sim/profile';
import type { Input } from './sim/racer';
import type { Tally } from './sim/session';
import { again, callOf, createShow, endsOf, home, leaveGate, playAgain, rise, shownOf, stepShow, survey, type Show } from './sim/show';
import { millisOf, packTape, routeOf, unpackTape, type Tape } from './sim/tape';
import { onPicture } from './sim/views';
import { timeText } from './sim/words';
import { createLoops, hum, playCue, playSign } from './sounds';
import { Hello } from './ui/Hello';
import { Hud } from './ui/Hud';
import { createPads, dropPads, placePads, readPads, touchPads, type Finger, type Pads } from './ui/pads';
import { RideButton } from './ui/parts';
import { Pause } from './ui/Pause';
import { Ranks } from './ui/Ranks';
import { Result } from './ui/Result';
import { Settings, type Setting } from './ui/Settings';
import { Tags, apart, type Tag } from './ui/Tags';
import { COLORS } from './ui/theme';
import { Title } from './ui/Title';
import type { Vec3 } from './math/vec';
import { RUN } from './world/runs';
import { readScenery } from './worlds';

/** Save data keys: what the game remembers about the player, and the tape of the best ride. */
const PROFILE_KEY = 'profile';
const tapeKey = (slope: string): string => `ghost:${slope}`;
/** Milliseconds until a white veil is over the picture, and until it is gone again. */
const VEIL_IN = 140;
const VEIL_OUT = 340;
/** Seconds after the finish line from which a tap opens the results at once. */
const HURRY = 1;

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context) : null;
}

/** The clock and the speed at the top, left of the app's own button, and the way down along the left edge. */
function dashOf(width: number, height: number, insets: Insets, pads: Pads): DashPlace {
  const size = Math.min(1.3, width / 390);
  const [left, top] = [insets.left, insets.top + 12];
  const wayTop = Math.max(top + 142 * size, height * 0.26);
  return { clockX: left + 130 * size, speedX: left + 260 * size, top, wayX: left + 34 * size, wayTop, wayLow: pads.restY - pads.baseRadius - Math.max(28, height * 0.13), size };
}

type Phase = 'loading' | 'no3d' | 'title' | 'ride' | 'pause' | 'result' | 'replay';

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
  /** The first picture is still over the mountain. */
  const [hello, setHello] = useState(true);
  const [sheet, setSheet] = useState<'settings' | 'ranks' | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [place, setPlace] = useState<number | null>(null);
  /** What there is to read on the mountain. */
  const [tags, setTags] = useState<readonly Tag[]>([]);
  /** The results were on the screen before, and nothing has to count up again. */
  const [seen, setSeen] = useState(false);
  /** The profile is one object that changes in place. This number goes up when it does, and the panels are drawn again. */
  const [version, setVersion] = useState(0);
  const [veil] = useState(() => new Animated.Value(0));

  const held = useRef({
    show: null as Show | null,
    /** The best ride. */
    tape: null as Tape | null,
    input: { steer: 0, brake: 0, tap: false } as Input,
    /** After a break the ride stands still until the first touch, so that nobody races without a thumb on the stick. */
    waits: false,
    loops: createLoops(),
    hud: createHud(),
    /** The camera has come to rest over the mountain, and the tags are there. */
    tagged: false,
    dash: dashOf(width, height, insets, pads),
    sharpness: createSharpness(PixelRatio.get()),
    /** This ride on the list of all players. */
    entry: null as Promise<LeaderboardRun | null> | null,
    busy: false,
  });

  // ---- Saving

  const save = useCallback(() => {
    storage.set(PROFILE_KEY, profile).catch(() => {
      // The game goes on; the next save may work.
    });
  }, [profile]);
  /** The ride stands still, and nothing is heard. */
  const hold = useCallback(() => {
    dropPads(pads);
    hum(held.current.loops, null);
    setPhase('pause');
  }, [pads]);
  // The player has opened the app's own menu, or has left the app.
  useEffect(
    () =>
      onPause(() => {
        save();
        const { show } = held.current;
        if (phase === 'ride' && show?.scene === 'run' && show.session.millis === null) hold();
      }),
    [hold, phase, save],
  );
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
  /** Changes what is on the stage while nobody sees it. */
  const behindVeil = useCallback(
    async (change: () => void) => {
      const now = held.current;
      if (now.busy) return;
      now.busy = true;
      cover(true);
      await later(VEIL_IN + 30);
      change();
      cover(false);
      now.busy = false;
    },
    [cover],
  );

  /** Puts the mountain on the stage. */
  const bring = useCallback(
    async (progress: (done: number) => void) => {
      const now = held.current;
      const picture = stage.current;
      if (!picture) return;
      const [scenery, tapes] = await Promise.all([readScenery(), Promise.all(NAMES.map((name) => storage.get(tapeKey(name)).then(unpackTape, () => null)))]);
      if (stage.current !== picture) return;
      await picture.load(scenery, progress);
      if (stage.current !== picture) return;
      const { course } = scenery.place.ground;
      const [ride] = tapes.flatMap((tape) => (tape ? [{ tape, millis: millisOf(tape, RUN.long) }] : [])).sort((a, b) => a.millis - b.millis);
      if (ride) restore(profile, course.nameOf(routeOf(ride.tape, course)), ride.millis);
      // A tape without its time is worth nothing.
      now.tape = ride && profile.best[RUN.id] ? ride.tape : null;
      now.show = createShow(scenery.place, null);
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
  }, [bring, canvas]);

  useEffect(() => {
    if (width > 0) stage.current?.resize(width, height, held.current.sharpness.pixels);
  }, [width, height, phase === 'loading']);
  useEffect(() => {
    placePads(pads, width, height, insets.bottom, profile.swapped);
    held.current.dash = dashOf(width, height, insets, pads);
  }, [pads, width, height, insets, profile, version]);

  // ---- One picture after the other

  /** The racer is over the line. */
  const finish = useCallback(() => {
    const now = held.current;
    const { show } = now;
    if (!show) return;
    const { millis, recorder, tally } = show.session;
    if (millis === null) return;
    const { course } = show.place.ground;
    const outcome = bank(profile, RUN, millis, tally.good, course.nameOf(routeOf(recorder.tape, course)));
    if (outcome.record) {
      now.tape = recorder.tape;
      storage.set(tapeKey(RUN.id), packTape(recorder.tape, millis / 1000)).catch(console.warn);
    }
    save();
    show.happy = outcome.record || outcome.medal > outcome.had;
    setPlace(null);
    setSeen(false);
    setEnding({ outcome, tally });
    // Without a connection the game is the same, so nothing that goes wrong here stops it.
    const { entry } = now;
    entry
      ?.then((ride) => ride?.submit({ millis, slope: RUN.id }))
      .then((answer) => {
        if (now.entry === entry) setPlace(answer?.boards.fastest?.rank ?? null);
      }, console.warn);
  }, [profile, save]);

  /** From the finish, or from the replay, up over the valley. */
  const showResult = useCallback(() => {
    const now = held.current;
    if (!now.show) return;
    rise(now.show);
    now.tagged = false;
    setTags([]);
    setPhase('result');
  }, []);
  const endReplay = useCallback(
    () =>
      void behindVeil(() => {
        setSeen(true);
        showResult();
      }),
    [behindVeil, showResult],
  );

  useGameLoop(
    (dt) => {
      const now = held.current;
      const picture = stage.current;
      const { show } = now;
      if (!picture || !show) return;
      if (watchPace(now.sharpness, dt)) picture.resize(width, height, now.sharpness.pixels);
      show.wide = width / height;
      const waits = phase === 'ride' && now.waits;
      const passed = phase === 'pause' || waits ? 0 : dt;
      if (passed > 0) {
        readPads(pads, now.input);
        stepShow(show, now.input, dt);
      }
      const { session } = show;
      const { pose } = show.racer;
      for (const cue of session.cues.splice(0)) {
        tell(now.hud, cue, show.clock, profile.metric);
        feelCue(show.camera, cue);
        if (cue.kind === 'land') picture.burst(pose, Math.min(1.4, cue.landing.hit / 7));
        else if (cue.kind === 'fall') picture.burst(pose, 1.8);
        else if (cue.kind === 'finish') finish();
        if ((cue.kind === 'fall' || cue.kind === 'graze') && cue.why === 'tree') picture.shed(pose);
        playCue(cue, profile.sound);
      }
      for (const what of show.signs.splice(0)) {
        if (what === 'result') showResult();
        else endReplay();
      }
      const shown = shownOf(show, passed);
      hum(now.loops, profile.sound && phase === 'ride' && !waits ? session.racer : null, session.millis === null ? shown.loud : 0);
      const paused = phase === 'pause';
      const dials = dialsOf(now.hud, show, profile.metric, profile.best[RUN.id] ?? null);
      const controls = { pads, call: callOf(show), steer: now.input.steer, air: session.racer.flight !== null, shown: paused ? 0 : show.controls };
      picture.draw(shown, passed, { controls, dials: paused ? { ...dials, dials: 0 } : dials, place: now.dash });

      if (phase === 'ride') {
        const next = waits ? GO : noteNow(now.hud, show, profile);
        setNote((current) => (current?.text === next?.text && current?.tone === next?.tone ? current : next));
      } else if (!now.tagged && !show.from && (show.scene === 'peak' || (show.scene === 'result' && shown.drawn >= 1))) {
        now.tagged = true;
        const [first, last] = endsOf(show.place);
        const tag = (at: Vec3, text: string, tone: Tag['tone'] = 0): Tag[] => {
          const seen = onPicture(show.view, at, width / height);
          return seen ? [{ x: seen.x * width, y: seen.y * height, text, tone }] : [];
        };
        if (show.scene === 'peak') setTags([...tag(first, 'Start'), ...tag(last, 'Finish')]);
        else {
          const { marks, note: part } = show;
          const time = timeText(session.millis ?? 0);
          const text = session.millis === profile.best[RUN.id] ? `Your best ${time}` : time;
          const others = apart([...(part ? tag(part.at, `${Math.abs(part.seconds).toFixed(2)} ${part.seconds > 0 ? 'won' : 'lost'} here`, part.seconds > 0 ? 1 : -1) : []), ...tag(first, 'Start')]);
          // The time stands at the first place from the middle of the line on where there is room for it.
          const free = marks.slice(Math.floor(marks.length * 0.45)).flatMap((at) => tag(at, text)).find((one) => apart([...others, one]).length > others.length);
          setTags(free ? [...others, free] : others);
        }
      }
    },
    phase !== 'loading' && phase !== 'no3d',
  );

  /** How high the panel is: the camera keeps the mountain over it. */
  const measure = useCallback(
    (high: number) => {
      const { show } = held.current;
      if (show) show.window = { left: 0.1, top: (insets.top + 20) / height, right: 0.9, low: Math.max(0.24, 1 - high / Math.max(1, height)) };
    },
    [height, insets.top],
  );

  // ---- Thumbs

  /** Passes the fingers on the picture to the controls. A finger on a button is on another view, and is left out. */
  const surface = useRef<unknown>(undefined);
  const touch = useCallback(
    (event: GestureResponderEvent, kind: 'grant' | 'start' | 'move' | 'release') => {
      const now = held.current;
      const { show } = now;
      const native = event.nativeEvent;
      if (kind === 'grant') surface.current = native.touches.find((entry) => entry.identifier === native.identifier)?.target;
      const fingers: Finger[] = [];
      if (kind !== 'release') {
        for (const entry of native.touches) {
          if (surface.current === undefined || entry.target === surface.current) fingers.push({ id: Number(entry.identifier), x: entry.pageX, y: entry.pageY });
        }
      }
      touchPads(pads, fingers);
      if (kind !== 'grant' || !show) return;
      if (phase === 'replay') endReplay();
      else if (now.waits || (show.scene === 'gate' && !now.busy)) {
        if (now.waits) now.waits = false;
        else leaveGate(show);
        // This tap was for the start, and not for a jump.
        pads.tapped = false;
      } else if (show.scene === 'run' && show.after > HURRY) showResult();
    },
    [endReplay, pads, phase, showResult],
  );

  // ---- Buttons

  const click = useCallback(() => playSign('ui', profile.sound), [profile]);
  const chime = useCallback(() => playSign('medal', profile.sound), [profile]);

  /** To the gate. From the title the camera goes there; from anywhere else it is there behind the veil. */
  const ride = useCallback(async () => {
    const now = held.current;
    if (!now.show || now.busy) return;
    click();
    // After the first ride, new players can choose a name for the list. The game asks once; later the list has a button for it.
    if (profile.rides > 0 && !profile.asked) {
      profile.asked = true;
      now.busy = true;
      await online.leaderboards.join().catch(console.warn);
      now.busy = false;
    }
    now.entry = online.leaderboards.start();
    now.entry.catch(console.warn);
    const toGate = (): void => {
      const { show } = now;
      if (!show) return;
      again(show, now.tape);
      if (!profile.ghost) show.ghost = null;
      stage.current?.cut();
      dropPads(pads);
      now.waits = false;
      now.hud = createHud();
      setNote(null);
      setEnding(null);
      setPhase('ride');
    };
    if (now.show.scene === 'title') toGate();
    else await behindVeil(toGate);
  }, [behindVeil, click, pads, profile]);
  const start = useCallback(() => void ride(), [ride]);
  const pause = useCallback(() => {
    click();
    hold();
  }, [click, hold]);
  const resume = useCallback(() => {
    click();
    const { show } = held.current;
    held.current.waits = show?.scene === 'run' && show.session.millis === null;
    setPhase('ride');
  }, [click]);
  const replay = useCallback(() => {
    click();
    void behindVeil(() => {
      if (!held.current.show) return;
      playAgain(held.current.show);
      stage.current?.cut();
      setPhase('replay');
    });
  }, [behindVeil, click]);

  /** Back to the first screen, with the racer at the gate. */
  const toTitle = useCallback(() => {
    const now = held.current;
    if (now.busy) return;
    click();
    save();
    hum(now.loops, null);
    void behindVeil(() => {
      if (now.show) home(now.show);
      stage.current?.cut();
      setEnding(null);
      setPhase('title');
    });
  }, [behindVeil, click, save]);
  const helloGone = useCallback(() => setHello(false), []);

  const openRanks = useCallback(() => {
    const now = held.current;
    click();
    if (now.show?.scene === 'title') {
      survey(now.show);
      now.tagged = false;
    }
    setSheet('ranks');
  }, [click]);
  const openSettings = useCallback(() => {
    click();
    setSheet('settings');
  }, [click]);
  const closeSheet = useCallback(() => {
    const { show } = held.current;
    click();
    save();
    const close = (): void => {
      setSheet(null);
      // The results come back as they were.
      setSeen(true);
    };
    if (show?.scene !== 'peak') return close();
    void behindVeil(() => {
      home(show);
      setTags([]);
      close();
    });
  }, [behindVeil, click, save]);
  const set = useCallback(
    (setting: Setting) => {
      profile[setting] = !profile[setting];
      setVersion((current) => current + 1);
      click();
    },
    [click, profile],
  );

  const touchable = phase === 'ride' || phase === 'replay';
  /** Under the clock. */
  const buttonsTop = insets.top + 12 + 61 * Math.min(1.3, width / 390);
  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="mountain"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => touchable}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => touch(event, 'grant')}
        onResponderStart={(event) => touch(event, 'start')}
        onResponderMove={(event) => touch(event, 'move')}
        onResponderEnd={(event) => touch(event, 'move')}
        onResponderRelease={(event) => touch(event, 'release')}
        onResponderTerminate={() => dropPads(pads)}
      >
        <Canvas ref={canvas} style={StyleSheet.absoluteFill} pointerEvents="none" />
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, { opacity: veil }]} pointerEvents="none" />
      {phase === 'ride' ? (
        <Hud
          note={note}
          outcome={ending?.outcome ?? null}
          insets={insets}
          width={width}
          top={buttonsTop}
          onPause={pause}
          onRestart={start}
        />
      ) : null}
      {phase === 'result' || sheet === 'ranks' ? <Tags tags={tags} width={width} /> : null}
      {phase === 'title' && sheet === null ? <Title insets={insets} width={width} height={height} profile={profile} onStart={start} onRanks={openRanks} onSettings={openSettings} /> : null}
      {sheet === 'settings' ? <Settings insets={insets} width={width} profile={profile} onSetting={set} onClose={closeSheet} /> : null}
      {sheet === 'ranks' ? <Ranks insets={insets} width={width} height={height} runs={profile.runs} onClose={closeSheet} onCover={measure} /> : null}
      {phase === 'pause' ? <Pause insets={insets} width={width} onResume={resume} onAgain={start} onHome={toTitle} /> : null}
      {phase === 'result' && sheet === null && ending ? (
        <Result
          insets={insets}
          width={width}
          height={height}
          outcome={ending.outcome}
          tally={ending.tally}
          metric={profile.metric}
          place={place}
          again={seen}
          onAgain={start}
          onReplay={replay}
          onRanks={openRanks}
          onHome={toTitle}
          onMedal={chime}
          onCover={measure}
        />
      ) : null}
      {phase === 'replay' ? <RideButton icon="close" label="End the replay" testID="end-replay" style={[styles.close, { top: buttonsTop, left: insets.left + 13 }]} onPress={endReplay} /> : null}
      {hello ? <Hello insets={insets} width={width} profile={profile} done={phase === 'no3d' ? null : loading} over={phase !== 'loading' && phase !== 'no3d'} onGone={helloGone} /> : null}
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
  screen: { flex: 1, backgroundColor: COLORS.dawn },
  veil: { backgroundColor: '#f4f8fd' },
  close: { position: 'absolute' },
});
