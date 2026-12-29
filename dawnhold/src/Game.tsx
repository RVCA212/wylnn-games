import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, Picture, createPicture, type SkImage, type SkPicture } from '@shopify/react-native-skia';
import { audio, haptics, onPause, online, storage, useGameLoop, usePersistentState, useSafeAreaInsets, type Insets } from '@wylnn/sdk';
import alarmSound from '../assets/alarm.m4a';
import attackSound from '../assets/attack.wav';
import builtSound from '../assets/built.m4a';
import cannon1Sound from '../assets/cannon1.wav';
import cannon2Sound from '../assets/cannon2.wav';
import chop1Sound from '../assets/chop1.wav';
import chop2Sound from '../assets/chop2.wav';
import chop3Sound from '../assets/chop3.wav';
import denySound from '../assets/deny.wav';
import effort1Sound from '../assets/effort1.wav';
import effort2Sound from '../assets/effort2.wav';
import effort3Sound from '../assets/effort3.wav';
import effort4Sound from '../assets/effort4.wav';
import eraSound from '../assets/era.m4a';
import fallSound from '../assets/fall.m4a';
import hammer1Sound from '../assets/hammer1.wav';
import hammer2Sound from '../assets/hammer2.wav';
import hammer3Sound from '../assets/hammer3.wav';
import hammer4Sound from '../assets/hammer4.wav';
import hit1Sound from '../assets/hit1.wav';
import hit2Sound from '../assets/hit2.wav';
import hit3Sound from '../assets/hit3.wav';
import hm1Sound from '../assets/hm1.m4a';
import hm2Sound from '../assets/hm2.m4a';
import hooves1Sound from '../assets/hooves1.wav';
import hooves2Sound from '../assets/hooves2.wav';
import hooves3Sound from '../assets/hooves3.wav';
import humSound from '../assets/hum.m4a';
import laughSound from '../assets/laugh.m4a';
import loseSound from '../assets/lose.m4a';
import march1Sound from '../assets/march1.wav';
import march2Sound from '../assets/march2.wav';
import orderSound from '../assets/order.wav';
import pick1Sound from '../assets/pick1.wav';
import pick2Sound from '../assets/pick2.wav';
import pick3Sound from '../assets/pick3.wav';
import placeSound from '../assets/place.wav';
import readySound from '../assets/ready.m4a';
import selectSound from '../assets/select.wav';
import shot1Sound from '../assets/shot1.wav';
import shot2Sound from '../assets/shot2.wav';
import talk1Sound from '../assets/talk1.m4a';
import talk2Sound from '../assets/talk2.m4a';
import talk3Sound from '../assets/talk3.m4a';
import talk4Sound from '../assets/talk4.m4a';
import themeMusic from '../assets/theme.m4a';
import upgradeSound from '../assets/upgrade.m4a';
import winSound from '../assets/win.m4a';
import { dailyBattle, loadDaily, loadWin, winOf, type DailyMatch, type DailyWin, type SavedDaily } from './daily';
import { createBrushes, type Brushes } from './draw/brushes';
import { drawFrame, makeFogImage, makeMapImage } from './draw/scene';
import { createSprites, type Sprites } from './draw/sprites';
import { createTerrainCache, invalidateTile } from './draw/terrain';
import { createAi, type AiLevel } from './sim/ai';
import { loadMatch, saveMatch, type SavedMatch } from './sim/save';
import { createWorld, type World } from './sim/world';
import { createRecognizer, type Touch } from './ui/gestures';
import { Hud } from './ui/Hud';
import { buildHud, type HudModel } from './ui/hudModel';
import { createListener, listen, type Noise } from './ui/noises';
import { act, advance, createSession, handleGesture, layout, type Action, type Cue, type Rect, type Session } from './ui/session';
import { Result, Title, type Opponents, type Sent } from './ui/Title';

/** Save data key of the match in progress. */
const MATCH_KEY = 'match';
/** The same for the daily battle, so that neither match replaces the other. */
const DAILY_KEY = 'daily';
/** A daily win that is on its way to the leaderboards. */
const WIN_KEY = 'dailyWin';
const SAVE_EVERY_SECONDS = 30;
/** The panels are brought up to date this often, and at once when the player does something. */
const HUD_EVERY_SECONDS = 0.25;
const MINIMAP_EVERY_SECONDS = 0.5;

/** What the player hears and feels for each cue of a match. */
const CUES: Record<Cue, { sounds: readonly number[]; volume: number; feel?: () => void }> = {
  select: { sounds: [selectSound], volume: 0.35, feel: () => haptics.selection() },
  order: { sounds: [orderSound], volume: 0.5, feel: () => haptics.impact('light') },
  attack: { sounds: [attackSound], volume: 0.55, feel: () => haptics.impact('medium') },
  place: { sounds: [placeSound], volume: 0.6, feel: () => haptics.impact('medium') },
  deny: { sounds: [denySound], volume: 0.5, feel: () => haptics.notify('error') },
  ready: { sounds: [readySound], volume: 0.45 },
  built: { sounds: [builtSound], volume: 0.55, feel: () => haptics.impact('light') },
  upgrade: { sounds: [upgradeSound], volume: 0.55 },
  era: { sounds: [eraSound], volume: 0.7, feel: () => haptics.notify('success') },
  alarm: { sounds: [alarmSound], volume: 0.7, feel: () => haptics.notify('warning') },
  hit: { sounds: [hit1Sound, hit2Sound, hit3Sound], volume: 0.3 },
  shot: { sounds: [shot1Sound, shot2Sound], volume: 0.25 },
  cannon: { sounds: [cannon1Sound, cannon2Sound], volume: 0.5 },
  fall: { sounds: [fallSound], volume: 0.5 },
  win: { sounds: [winSound], volume: 0.8, feel: () => haptics.notify('success') },
  lose: { sounds: [loseSound], volume: 0.8, feel: () => haptics.notify('error') },
};

/** The player's choice on the title screen. Haptics stay on without the sounds. */
let soundsOn = true;

/** The sound that was last played from each list. */
const lastPicked = new Map<readonly number[], number>();

/** Picks one of the sounds, but not the one that was played last: that would sound like a machine. */
function pickSound(sounds: readonly number[]): number {
  const others = sounds.length > 1 ? sounds.filter((sound) => sound !== lastPicked.get(sounds)) : sounds;
  const sound = others[Math.floor(Math.random() * others.length)]!;
  lastPicked.set(sounds, sound);
  return sound;
}

function playCue(cue: Cue): void {
  const entry = CUES[cue];
  if (soundsOn) audio.play(pickSound(entry.sounds), { volume: entry.volume });
  entry.feel?.();
}

/** The noises of the people on the map. One of the sounds is picked each time. They stay under the cues. */
const NOISES: Record<Noise, { sounds: readonly number[]; volume: number }> = {
  chop: { sounds: [chop1Sound, chop2Sound, chop3Sound], volume: 0.12 },
  pick: { sounds: [pick1Sound, pick2Sound, pick3Sound], volume: 0.1 },
  hammer: { sounds: [hammer1Sound, hammer2Sound, hammer3Sound, hammer4Sound], volume: 0.25 },
  march: { sounds: [march1Sound, march2Sound], volume: 0.22 },
  hooves: { sounds: [hooves1Sound, hooves2Sound, hooves3Sound], volume: 0.3 },
  talk: { sounds: [talk1Sound, talk2Sound, talk3Sound, talk4Sound, hm1Sound, hm2Sound, laughSound, humSound], volume: 0.22 },
  effort: { sounds: [effort1Sound, effort2Sound, effort3Sound, effort4Sound], volume: 0.18 },
};

function playNoise(noise: Noise, loudness: number): void {
  if (!soundsOn) return;
  const { sounds, volume } = NOISES[noise];
  audio.play(pickSound(sounds), { volume: volume * loudness });
}

const MUSIC_VOLUME = 0.2;

const silent = (): void => {};

function randomSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff);
}

/** The match that plays by itself behind the title screen: the computer on both sides. */
function createDemo(): Session {
  return createSession(createWorld({ seed: randomSeed(), ai: ['normal', 'normal'] }, createAi), null, silent);
}

function minimapRect(height: number, insets: Insets): Rect {
  const size = Math.min(112, Math.round(height * 0.3));
  return { x: insets.left + 12, y: height - insets.bottom - 12 - size, width: size, height: size };
}

// ---------------------------------------------------------------------------
// The map

/**
 * The canvas. It keeps the picture of the current frame in its own state, so
 * that a new frame does not render the panels over it again.
 */
const Scene = memo(function Scene({ register }: { register: (show: (picture: SkPicture) => void) => void }) {
  const [picture, setPicture] = useState<SkPicture | null>(null);
  useEffect(() => register(setPicture), [register]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>{picture ? <Picture picture={picture} /> : null}</Canvas>
    </View>
  );
});

interface BoardProps {
  session: Session;
  brushes: Brushes;
  sprites: Sprites;
  /** False behind the title and result screens: no panels, and touches do nothing. */
  live: boolean;
  width: number;
  height: number;
  insets: Insets;
  onSave: (match: SavedMatch) => void;
  onOver: () => void;
  /** The player has held a button down for the first time. */
  onHeld: () => void;
}

/** A match on screen: the map, the touches on it and the panels over it. */
function Board({ session, brushes, sprites, live, width, height, insets, onSave, onOver, onHeld }: BoardProps) {
  const art = useMemo(() => ({ brushes, sprites, terrain: createTerrainCache(session.world.size) }), [brushes, sprites, session]);
  const recognizer = useMemo(createRecognizer, []);
  const listener = useMemo(createListener, []);
  const minimap = useMemo(() => minimapRect(height, insets), [height, insets]);
  const [hud, setHud] = useState<HudModel>(() => buildHud(session));

  const show = useRef<(picture: SkPicture) => void>(silent);
  const register = useCallback((next: (picture: SkPicture) => void) => {
    show.current = next;
  }, []);

  const images = useRef<{ fog: SkImage | null; map: SkImage | null; fogPixels: Uint8Array; mapPixels: Uint8Array }>(null);
  if (images.current === null) {
    const bytes = session.world.size * session.world.size * 4;
    images.current = { fog: null, map: null, fogPixels: new Uint8Array(bytes), mapPixels: new Uint8Array(bytes) };
  }
  const clock = useRef({ hud: 0, map: -1, save: 0, over: false });

  const save = useCallback(() => {
    if (!live || session.world.winner !== -1) return;
    onSave(saveMatch(session.world, session.vision));
  }, [live, session, onSave]);

  // Wylnn pauses the game when the player opens its menu or leaves the app: a good moment to save.
  useEffect(() => onPause(save), [save]);

  useGameLoop((dt) => {
    const held = images.current!;
    const times = clock.current;
    layout(session, width, height, live ? minimap : { x: 0, y: 0, width: 0, height: 0 });
    advance(session, dt);
    for (const gesture of recognizer.tick(session.time)) handleGesture(session, gesture);

    for (const tile of session.changedTiles) invalidateTile(art.terrain, tile);
    session.changedTiles.length = 0;

    if (session.staleFog) {
      session.staleFog = false;
      held.fog?.dispose();
      held.fog = makeFogImage(session, held.fogPixels);
    }
    if (session.staleMap && session.time - times.map >= MINIMAP_EVERY_SECONDS) {
      session.staleMap = false;
      times.map = session.time;
      held.map?.dispose();
      held.map = makeMapImage(session, held.mapPixels);
    }

    show.current(createPicture((canvas) => drawFrame(canvas, art, session, held.fog, held.map), { width, height }));

    if (!live) return;
    if (session.world.winner === -1) listen(listener, session, dt, playNoise);
    if (session.dirty || session.time - times.hud >= HUD_EVERY_SECONDS) {
      session.dirty = false;
      times.hud = session.time;
      setHud(buildHud(session));
    }
    if (session.time - times.save >= SAVE_EVERY_SECONDS) {
      times.save = session.time;
      save();
    }
    if (session.world.winner !== -1 && !times.over) {
      times.over = true;
      onOver();
    }
  });

  /**
   * Passes the fingers on the map to the gesture recognizer. A finger on a
   * button is on another view, and is left out.
   */
  const view = useRef<unknown>(undefined);
  const touch = useCallback(
    (event: GestureResponderEvent, phase: 'grant' | 'change' | 'release') => {
      const native = event.nativeEvent;
      if (phase === 'grant') view.current = native.touches.find((entry) => entry.identifier === native.identifier)?.target;
      const fingers: Touch[] = [];
      if (phase !== 'release') {
        for (const entry of native.touches) {
          if (view.current === undefined || entry.target === view.current) fingers.push({ id: Number(entry.identifier), x: entry.pageX, y: entry.pageY });
        }
      }
      const pencil = session.pencil && session.touch === 'map';
      for (const gesture of recognizer.touches(fingers, session.time, pencil)) handleGesture(session, gesture);
    },
    [recognizer, session],
  );

  const onAction = useCallback(
    (action: Action) => {
      if (action.type === 'read') onHeld();
      act(session, action);
      session.dirty = false;
      setHud(buildHud(session));
    },
    [session, onHeld],
  );

  // The same tree with and without the panels, so that the canvas stays in place when a match ends.
  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="map"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => live}
        onResponderGrant={(event) => touch(event, 'grant')}
        onResponderStart={(event) => touch(event, 'change')}
        onResponderMove={(event) => touch(event, 'change')}
        onResponderEnd={(event) => touch(event, 'change')}
        onResponderRelease={(event) => touch(event, 'release')}
        onResponderTerminate={() => {
          for (const gesture of recognizer.cancel()) handleGesture(session, gesture);
        }}
      >
        <Scene register={register} />
      </View>
      {live ? <Hud model={hud} insets={insets} minimap={minimap} onAction={onAction} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// The game

type Phase = 'title' | 'match' | 'over';

export function Game() {
  // The size of the game's own view. The window is only a first guess: Wylnn
  // turns the screen for a sideways game, and the view is laid out after that.
  const window = useWindowDimensions();
  const [laidOut, setLaidOut] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = laidOut ?? window;
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setLaidOut((current) => (current && current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight }));
  }, []);
  const insets = useSafeAreaInsets();
  const brushes = useMemo(createBrushes, []);
  const sprites = useMemo(() => createSprites(PixelRatio.get()), []);

  const [level, setLevel] = usePersistentState<AiLevel>('level', 'normal');
  const [opponents, setOpponents] = usePersistentState<Opponents>('opponents', 1);
  const [music, setMusic, musicLoaded] = usePersistentState('music', true);
  const [sounds, setSounds] = usePersistentState('sounds', true);
  /** The player knows that a button can be held down to learn more. */
  const [knowsHold, setKnowsHold] = usePersistentState('knowsHold', false);
  const [phase, setPhase] = useState<Phase>('title');
  /** `round` goes up with every new session, so that each one gets a fresh board. */
  const [{ session, round, daily }, setCurrent] = useState<{ session: Session; round: number; daily: DailyMatch | null }>(() => ({
    session: createDemo(),
    round: 0,
    daily: null,
  }));
  /** A match from an earlier visit that can be continued. */
  const [resume, setResume] = useState<{ world: World; explored: Uint8Array } | null>(null);
  const [savedDaily, setSavedDaily] = useState<ReturnType<typeof loadDaily>>(null);
  const [sent, setSent] = useState<Sent>('none');
  /** Goes up when a win reached the leaderboards. */
  const [refresh, setRefresh] = useState(0);

  /** Sends a daily win. It stays in the save data until it arrived; sent twice, it counts once. */
  const send = useCallback(async (win: DailyWin) => {
    setSent('sending');
    try {
      await storage.set(WIN_KEY, win);
      const { run, ...result } = win;
      const { boards } = await online.leaderboards.resume(run).submit(result);
      setSent({ rank: boards.daily?.rank ?? null });
      setRefresh((count) => count + 1);
      await storage.remove(WIN_KEY);
    } catch (error) {
      console.warn(error);
      setSent('failed');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    storage
      .get(MATCH_KEY)
      .then((data) => {
        const loaded = data === null ? null : loadMatch(data);
        if (!cancelled && loaded) setResume(loaded);
      })
      .catch(() => {
        // Save data that cannot be read is treated as no save data.
      });
    Promise.all([storage.get(DAILY_KEY), storage.get(WIN_KEY)])
      .then(([match, win]) => {
        if (cancelled) return;
        setSavedDaily(loadDaily(match));
        const unsent = loadWin(win);
        if (unsent) void send(unsent);
      })
      .catch(() => {
        // The same here.
      });
    return () => {
      cancelled = true;
    };
  }, [send]);

  // The music goes on from the title into the match, and makes room for the fanfare at the end.
  // It waits for the saved choice, so that it never starts for a player who turned it off.
  const hasMusic = musicLoaded && music && phase !== 'over';
  useEffect(() => {
    if (!hasMusic) return;
    const playing = audio.play(themeMusic, { loop: true, volume: MUSIC_VOLUME });
    return () => playing.stop();
  }, [hasMusic]);

  useEffect(() => {
    soundsOn = sounds;
  }, [sounds]);

  const begin = useCallback(
    (next: Session, nextPhase: Phase, nextDaily: DailyMatch | null = null) => {
      next.teachHold = !knowsHold;
      setCurrent((current) => ({ session: next, round: current.round + 1, daily: nextDaily }));
      setPhase(nextPhase);
    },
    [knowsHold],
  );
  const held = useCallback(() => setKnowsHold(true), [setKnowsHold]);

  const start = useCallback(() => {
    haptics.selection();
    setResume(null);
    const rivals = new Array<AiLevel>(opponents).fill(level);
    begin(createSession(createWorld({ seed: randomSeed(), corner: Math.floor(Math.random() * 4), ai: [null, ...rivals] }, createAi), null, playCue), 'match');
  }, [begin, level, opponents]);

  const proceed = useCallback(() => {
    if (!resume) return;
    haptics.selection();
    setResume(null);
    begin(createSession(resume.world, resume.explored, playCue), 'match');
  }, [begin, resume]);

  const startDaily = useCallback(
    (next: DailyMatch) => {
      haptics.selection();
      setSavedDaily(null);
      const { seed, corner, rivals } = dailyBattle(next.day);
      begin(createSession(createWorld({ seed, corner, ai: [null, ...rivals] }, createAi), null, playCue), 'match', next);
    },
    [begin],
  );

  const proceedDaily = useCallback(() => {
    if (!savedDaily) return;
    haptics.selection();
    setSavedDaily(null);
    const { day, run, world, explored } = savedDaily;
    begin(createSession(world, explored, playCue), 'match', { day, run });
  }, [begin, savedDaily]);

  const save = useCallback(
    (match: SavedMatch) => {
      const saving = daily ? storage.set(DAILY_KEY, { ...daily, match } satisfies SavedDaily) : storage.set(MATCH_KEY, match);
      saving.catch(() => {
        // The match goes on; the next save may work.
      });
    },
    [daily],
  );

  const sendWin = useCallback(() => {
    const win = daily && winOf(daily, session.world);
    if (win) void send(win);
    else setSent('none');
  }, [daily, send, session]);

  const finish = useCallback(() => {
    setPhase('over');
    storage.remove(daily ? DAILY_KEY : MATCH_KEY).catch(() => {
      // Nothing to do. At worst the player can continue from the last save of the match.
    });
    sendWin();
  }, [daily, sendWin]);

  const again = useCallback(() => {
    haptics.selection();
    begin(createDemo(), 'title');
  }, [begin]);

  return (
    <View style={styles.screen} onLayout={measure}>
      <Board
        key={round}
        session={session}
        brushes={brushes}
        sprites={sprites}
        live={phase === 'match'}
        width={width}
        height={height}
        insets={insets}
        onSave={save}
        onOver={finish}
        onHeld={held}
      />
      {phase === 'title' ? (
        <Title
          insets={insets}
          level={level}
          onLevel={setLevel}
          opponents={opponents}
          onOpponents={setOpponents}
          music={music}
          onMusic={setMusic}
          sounds={sounds}
          onSounds={setSounds}
          onStart={start}
          onContinue={resume ? proceed : null}
          daily={{ refresh, onStart: startDaily, savedDay: savedDaily?.day ?? null, onContinue: proceedDaily }}
        />
      ) : null}
      {phase === 'over' ? (
        <Result
          insets={insets}
          won={session.world.winner === session.viewer}
          ticks={session.world.tick}
          stats={session.world.players[session.viewer].stats}
          onAgain={again}
          daily={daily && { day: daily.day, sent, refresh, onSend: sendWin }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#10160F',
  },
});
