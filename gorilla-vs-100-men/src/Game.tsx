/** The game: it opens the clearing, passes the thumbs on to the gorilla, and shows the panels over it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { onPause, online, storage, useGameLoop, useSafeAreaInsets, type Insets, type LeaderboardRun } from '@wylnn/sdk';
import { clamp, smoothstep } from './math/numbers';
import type { DashPlace } from './render/dash';
import { createSharpness, watchPace } from './render/sharpness';
import { createStage, type Stage } from './render/stage';
import { createBattle, knockedOut, type Battle } from './sim/battle';
import { EVENT } from './sim/events';
import { createEye } from './sim/eye';
import type { Wish } from './sim/gorilla';
import { LONGEST, SHORTEST, bank, newProfile, readProfile, type Profile } from './sim/profile';
import { createSounds } from './sounds';
import { Hello } from './ui/Hello';
import { createHud, resetHud, say, stepHud, tellHud } from './ui/hud';
import { createPads, donePads, dropPads, placePads, readPads, touchPads, type Finger } from './ui/pads';
import { Pause } from './ui/Pause';
import { Ranks } from './ui/Ranks';
import { Result, type Ending } from './ui/Result';
import { Settings, type Setting } from './ui/Settings';
import { COLORS } from './ui/theme';
import { Title } from './ui/Title';

/** Save data key: what the game remembers about the player. */
const PROFILE_KEY = 'profile';
/** Milliseconds until a dark veil is over the picture, and until it is gone again. */
const VEIL_IN = 150;
const VEIL_OUT = 360;
/** Seconds from the end of a fight until the big words come, until the results do, and until a tap may open them. */
const WORDS = 1.1;
const RESULTS = 4.4;
const HURRY = 2;
/** The button of the app is in the upper right corner. So much room stays free for it, in points. */
const CORNER = 64;
/** The picture is not worked out more often than every so many seconds: a screen that shows 120 a second gets 60, and one with 90 all of them. */
const PICTURE = 0.01;
/** So many fights come with hints. */
const TAUGHT = 2;

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef, progress: (done: number) => void): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context, progress) : null;
}

/** Where the bars are. */
function dashOf(width: number, height: number, insets: Insets): DashPlace {
  const size = clamp(Math.min(height / 390, width / 800), 0.8, 1.5);
  return { left: Math.max(insets.left, 14) + 4, right: width - Math.max(insets.right, 8) - CORNER, top: Math.max(insets.top, 10) + 2, width, height, size };
}

type Phase = 'loading' | 'no3d' | 'title' | 'fight' | 'pause' | 'result';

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
  /** The first picture is still over the jungle. */
  const [hello, setHello] = useState(true);
  const [sheet, setSheet] = useState<'settings' | 'ranks' | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [rank, setRank] = useState<number | null>(null);
  /** The profile is one object that changes in place. This number goes up when it does, and the panels are drawn again. */
  const [version, setVersion] = useState(0);
  const [veil] = useState(() => new Animated.Value(0));
  const sounds = useMemo(() => createSounds(profile.sound), [profile]);

  const held = useRef({
    battle: null as Battle | null,
    eye: createEye(),
    hud: createHud(),
    wish: { x: 0, z: 0, swipe: false, slam: false, grab: false, charge: false, roar: false } as Wish,
    dash: dashOf(width, height, insets),
    sharpness: createSharpness(PixelRatio.get()),
    /** How far the buttons are there, and how dark it is behind what is written on the left half. */
    controls: 0,
    shade: 1,
    /** Seconds since the last picture. */
    passed: 0,
    /** Seconds since the fight went on after a break: it gets going softly. */
    going: 9,
    /** The rage was full before this picture, and the big words of the end were there. */
    full: false,
    told: false,
    /** This fight on the list of all players. */
    entry: null as Promise<LeaderboardRun | null> | null,
    busy: false,
  });

  // ---- Saving

  const save = useCallback(() => {
    storage.set(PROFILE_KEY, profile).catch(() => {
      // The game goes on; the next save may work.
    });
  }, [profile]);
  // The player has opened the app's own menu, or has left the app.
  useEffect(
    () =>
      onPause(() => {
        save();
        dropPads(pads);
        if (phase !== 'fight' || held.current.battle?.stage !== 'fight') return;
        sounds.quiet();
        setPhase('pause');
      }),
    [pads, phase, save, sounds],
  );
  // No sound is left behind when the game goes away.
  useEffect(() => () => sounds.quiet(), [sounds]);

  // ---- The stage

  /** Changes what is on the stage while nobody sees it. */
  const behindVeil = useCallback(
    async (change: () => void) => {
      const now = held.current;
      if (now.busy) return;
      now.busy = true;
      const cover = (to: number, duration: number) => Animated.timing(veil, { toValue: to, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
      cover(1, VEIL_IN);
      await later(VEIL_IN + 30);
      change();
      cover(0, VEIL_OUT);
      now.busy = false;
    },
    [veil],
  );
  /** Everybody to his place, and the eye too. */
  const gather = useCallback(() => {
    const now = held.current;
    if (!now.battle) return;
    now.battle.gather(1 + Math.floor(Math.random() * 1e6));
    now.eye.beside = false;
    now.eye.cut(now.battle, width / Math.max(1, height));
    stage.current?.clear();
  }, [height, width]);

  useEffect(() => {
    let closed = false;
    const opening = openStage(canvas.current!, (done) => {
      if (!closed) setLoading(done);
    }).catch((error: unknown) => {
      console.error(error);
      return null;
    });
    void opening.then((opened) => {
      if (closed) return;
      stage.current = opened;
      if (!opened) return setPhase('no3d');
      const { ape, men, moves } = opened.files;
      held.current.battle = createBattle(ape.notes, { bones: men.notes.bones, moves: moves.notes, joints: moves.whole<Int16Array>('joints') });
      setPhase('title');
    });
    return () => {
      closed = true;
      stage.current = null;
      void opening.then((opened) => opened?.dispose());
    };
  }, [canvas]);

  const open = phase !== 'loading' && phase !== 'no3d';
  useEffect(() => {
    if (open && width > 0) stage.current?.resize(width, height, held.current.sharpness.pixels);
  }, [width, height, open]);
  useEffect(() => {
    placePads(pads, width, height, insets, profile.swapped);
    held.current.dash = dashOf(width, height, insets);
  }, [pads, width, height, insets, profile, version]);
  // The first look at the clearing.
  useEffect(() => {
    if (open && held.current.battle?.stage === 'wait') gather();
  }, [open]);

  // ---- One picture after the other

  /** The fight is over: the result is kept, and sent to the list of all players. */
  const finish = useCallback(
    (battle: Battle) => {
      const now = held.current;
      const won = battle.stage === 'won';
      const score = { men: knockedOut(battle), millis: clamp(Math.round(battle.time * 1000), SHORTEST, LONGEST) };
      const record = bank(profile, score);
      save();
      setRank(null);
      setEnding({ score, won, record, best: profile.best });
      // Without a connection the game is the same, so nothing that goes wrong here stops it.
      const { entry } = now;
      if (score.men === 0) return;
      entry
        ?.then((run) => run?.submit({ men: score.men, millis: score.millis }))
        .then((answer) => {
          if (now.entry === entry) setRank(answer?.boards.toughest?.rank ?? null);
        }, console.warn);
    },
    [profile, save],
  );
  const showResult = useCallback(() => {
    held.current.eye.beside = true;
    dropPads(pads);
    setPhase('result');
  }, [pads]);

  useGameLoop((seconds) => {
    const now = held.current;
    const picture = stage.current;
    const { battle, eye, hud } = now;
    if (!picture || !battle) return;
    now.passed += seconds;
    if (now.passed < PICTURE) return;
    const real = now.passed;
    now.passed = 0;
    if (watchPace(now.sharpness, real)) {
      const { pixels, most } = now.sharpness;
      picture.resize(width, height, pixels);
      picture.detail(pixels / most);
    }
    const fighting = phase === 'fight' && battle.stage === 'fight';
    now.going += real;
    const dt = phase === 'pause' ? 0 : real * (now.going < 1 ? 0.15 + 0.85 * smoothstep(0, 1, now.going) : 1);
    const { gorilla } = battle;
    if (fighting) {
      readPads(pads, now.wish, eye.yaw);
      eye.turn(pads.turn);
      // Under the heap it does not matter where one taps.
      if (gorilla.act === 'buried') for (; pads.taps > 0; pads.taps -= 1) gorilla.tug();
    }
    pads.turn = pads.taps = 0;
    if (dt > 0) {
      battle.update(dt, now.wish);
      donePads(pads);
      battle.events.read((kind, x, y, z, much) => {
        picture.happen(kind, x, y, z, much);
        eye.happen(kind, x, y, z, much);
        tellHud(hud, kind, much);
        sounds.happen(kind, much, Math.hypot(x - eye.view.x, z - eye.view.z));
        if (kind === EVENT.won || kind === EVENT.lost) finish(battle);
        else if (kind === EVENT.roar && gorilla.act === 'roar') say(hud, 'RAGE!', 1.3, 'orange', 'low');
      });
      eye.step(battle, dt, width / height);
      stepHud(hud, battle, dt);
    }
    if (fighting) {
      const full = gorilla.anger >= 1;
      if (full && !now.full) sounds.sign('ready');
      now.full = full;
    } else if (phase === 'fight' && battle.stage !== 'fight') {
      if (!now.told && battle.since > WORDS) {
        now.told = true;
        sounds.sign('end');
        const won = battle.stage === 'won';
        say(hud, won ? 'GORILLA WINS' : 'THE MEN WIN', RESULTS - WORDS - 0.1, won ? 'orange' : 'cream', 'end');
      }
      if (battle.since > RESULTS) showResult();
    }
    now.controls += ((fighting && phase === 'fight' ? 1 : 0) - now.controls) * Math.min(1, real * 7);
    now.shade += (((phase === 'title' || phase === 'result') && sheet === null ? 1 : 0) - now.shade) * Math.min(1, real * 5);
    sounds.step(phase === 'pause' ? null : battle, real);
    picture.draw(battle, eye.view, dt, { hud, pads, place: now.dash, controls: now.controls, shade: now.shade });
  }, open);

  // ---- Thumbs

  /** Passes the fingers on the picture to the controls. A finger on a button is on another view, and is left out. */
  const surface = useRef<unknown>(undefined);
  const touch = useCallback(
    (event: GestureResponderEvent, kind: 'grant' | 'start' | 'move' | 'release') => {
      const native = event.nativeEvent;
      if (kind === 'grant') surface.current = native.touches.find((entry) => entry.identifier === native.identifier)?.target;
      const fingers: Finger[] = [];
      if (kind !== 'release') {
        for (const entry of native.touches) {
          if (surface.current === undefined || entry.target === surface.current) fingers.push({ id: Number(entry.identifier), x: entry.pageX, y: entry.pageY });
        }
      }
      touchPads(pads, fingers);
      const { battle } = held.current;
      if (kind === 'grant' && battle && battle.stage !== 'fight' && battle.stage !== 'wait' && battle.since > HURRY) showResult();
    },
    [pads, showResult],
  );

  // ---- Buttons

  const click = useCallback(() => sounds.sign('ui'), [sounds]);

  /** From the title he is already there, and the eye goes behind him. From anywhere else everybody is back in his place behind the veil. */
  const fight = useCallback(async () => {
    const now = held.current;
    if (!now.battle || now.busy) return;
    click();
    // After the first fight, new players can choose a name for the list. The game asks once; later the list has a button for it.
    if (profile.fights > 0 && !profile.asked) {
      profile.asked = true;
      now.busy = true;
      await online.leaderboards.join().catch(console.warn);
      now.busy = false;
    }
    now.entry = online.leaderboards.start();
    now.entry.catch(console.warn);
    const begin = (): void => {
      const { battle } = now;
      if (!battle) return;
      if (battle.stage !== 'wait') gather();
      battle.fight();
      now.eye.beside = false;
      dropPads(pads);
      resetHud(now.hud, profile.fights < TAUGHT);
      say(now.hud, 'FIGHT!', 1.5);
      now.going = 9;
      now.full = now.told = false;
      setEnding(null);
      setPhase('fight');
      sounds.sign('fight');
    };
    if (now.battle.stage === 'wait') begin();
    else await behindVeil(begin);
  }, [behindVeil, click, gather, pads, profile, sounds]);
  const start = useCallback(() => void fight(), [fight]);
  const goOn = useCallback(() => {
    click();
    dropPads(pads);
    held.current.going = 0;
    setPhase('fight');
  }, [click, pads]);
  const toTitle = useCallback(() => {
    const now = held.current;
    if (now.busy) return;
    click();
    now.entry = null;
    void behindVeil(() => {
      gather();
      resetHud(now.hud, false);
      now.hud.shown = 0;
      setEnding(null);
      setPhase('title');
    });
  }, [behindVeil, click, gather]);
  const helloGone = useCallback(() => setHello(false), []);
  const openRanks = useCallback(() => {
    click();
    setSheet('ranks');
  }, [click]);
  const openSettings = useCallback(() => {
    click();
    setSheet('settings');
  }, [click]);
  const closeSheet = useCallback(() => {
    click();
    save();
    setSheet(null);
  }, [click, save]);
  const set = useCallback(
    (setting: Setting) => {
      profile[setting] = !profile[setting];
      if (setting === 'sound') sounds.turn(profile.sound);
      setVersion((current) => current + 1);
      click();
    },
    [click, profile, sounds],
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="clearing"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => phase === 'fight'}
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
      {phase === 'title' && sheet === null ? <Title insets={insets} height={height} profile={profile} late={hello} onStart={start} onRanks={openRanks} onSettings={openSettings} /> : null}
      {phase === 'pause' ? <Pause insets={insets} width={width} height={height} onGo={goOn} onAgain={start} onHome={toTitle} /> : null}
      {phase === 'result' && sheet === null && ending ? <Result insets={insets} height={height} ending={ending} rank={rank} onAgain={start} onRanks={openRanks} onHome={toTitle} /> : null}
      {sheet === 'settings' ? <Settings insets={insets} width={width} height={height} profile={profile} onChange={set} onClose={closeSheet} /> : null}
      {sheet === 'ranks' ? <Ranks insets={insets} width={width} height={height} onClose={closeSheet} /> : null}
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, { opacity: veil }]} pointerEvents="none" />
      {hello ? <Hello insets={insets} width={width} height={height} fights={profile.fights} done={phase === 'no3d' ? null : loading} over={open} onGone={helloGone} /> : null}
    </View>
  );
}

export function Game() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [size, setSize] = useState({ width: window.width, height: window.height });
  useEffect(() => {
    storage.get(PROFILE_KEY).then(
      (saved) => setProfile(readProfile(saved)),
      () => setProfile(newProfile()),
    );
  }, []);
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
  }, []);
  return (
    <View style={styles.all} onLayout={measure}>
      {profile ? <Play profile={profile} width={size.width} height={size.height} insets={insets} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1, overflow: 'hidden', backgroundColor: COLORS.night },
  veil: { backgroundColor: '#070a05' },
});
