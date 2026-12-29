import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, useCanvasRef, type CanvasRef } from 'react-native-webgpu';
import { haptics, onPause, readAsset, storage, useGameLoop, useSafeAreaInsets, type Insets } from '@wylnn/sdk';
import landFile from '../assets/course/land.glb';
import { readLand, type Land } from './course/land';
import type { Outfit } from './golfer/outfit';
import { newShowing, showMirror, showPlay, showScene, type Bar } from './render/show';
import { createStage, type Stage } from './render/stage';
import { distance, headingTo, type Spot } from './sim/aim';
import { circleView, direct, headingOf, newDirector, newMirror, onScreen, pick, type Angle, type Band, type View as CameraView } from './sim/camera';
import { askCaddie, goOn, newPlay, setCurve, setTarget, setType, skipIntro, step, stepClub, stopSwing, takeRelief, tap, typesHere, type Play } from './sim/play';
import { newRound, type Round } from './sim/round';
import { ROUND_KEY, SAVE_KEY, readRound, readSave, recordRound, setupFor, type Save, type Settings } from './sim/save';
import { hum, newAmbience, playCues } from './sounds';
import { HoleCard, RoundCard } from './ui/Cards';
import { Hud } from './ui/Hud';
import { buildHud, type HudModel } from './ui/hudModel';
import { How, NoCourse, NoPicture, Pause, Setup, Title } from './ui/Menu';
import { INK } from './ui/theme';
import { Wardrobe } from './ui/Wardrobe';

/** Pixels for each point of the screen, to each side. A phone that is too slow for the most gets fewer, step by step. */
const MOST_PIXELS = 2;
const LEAST_PIXELS = 1.25;
/** A picture that takes longer than this many seconds is late, and this many seconds of late pictures are too many. */
const LATE = 1 / 40;
const TOO_LATE = 1.5;
/** After the pixels, the fine ground gives way: this is how near it comes at the least. */
const LEAST_DETAIL = 0.6;

/** A finger that has moved this far is dragging, not tapping. In points. */
const DRAG_START = 7;
/** How far a drag across the picture turns the aim, in radians a point, and how much it stretches the shot. */
const TURN = 0.0016;
const STRETCH = 0.0032;
/** How far a drag turns the golfer who is trying clothes on, in radians a point. */
const SPIN = 0.011;
/** The height of the words between the golfer and the panel then, in points. */
const HINT = 26;

/** Seconds, on a clock that only goes forward. */
const clockNow: () => number = typeof performance !== 'undefined' && typeof performance.now === 'function' ? () => performance.now() / 1000 : () => Date.now() / 1000;

/** `null` when the phone cannot draw in 3D. */
async function openStage(canvas: CanvasRef, land: Land, progress: (done: number) => void): Promise<Stage | null> {
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  const context = adapter ? canvas.getContext('webgpu') : null;
  return context ? createStage(context, land, progress) : null;
}

type Screen = 'loading' | 'no3d' | 'title' | 'play';
type Sheet = null | 'setup' | 'pause' | 'how' | 'outfit';

interface CourseProps {
  land: Land;
  save: Save;
  /** A round from the last visit that can be played on. */
  stored: Round | null;
  width: number;
  height: number;
  insets: Insets;
}

/** The course on the screen, the round on it, and the panels over it. */
function Course({ land, save, stored, width, height, insets }: CourseProps) {
  const canvas = useCanvasRef();
  const stage = useRef<Stage | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [loading, setLoading] = useState(0);
  const [resume, setResume] = useState<Round | null>(stored);
  const [hud, setHud] = useState<HudModel | null>(null);
  const [best, setBest] = useState(false);
  /** The save data is one object that changes in place. This number goes up when the player changes something, and the pages are drawn again. */
  const [, setVersion] = useState(0);
  const settings = save.settings;
  const pars = useMemo(() => land.course.holes.map((hole) => hole.par), [land]);

  const held = useRef({
    play: null as Play | null,
    director: newDirector(),
    showing: newShowing(),
    angle: 'behind' as Angle,
    /** Where the player's finger wants the mark: taken up once a picture. */
    pending: null as Spot | null,
    hud: '',
    pixels: Math.min(PixelRatio.get(), MOST_PIXELS),
    detail: 1,
    /** Seconds of late pictures. */
    late: 0,
    /** Seconds on the title page, for the camera there. */
    time: 0,
    view: { x: 0, y: 0, z: 0, toX: 0, toY: 0, toZ: 0, fov: 0.9 } as CameraView,
    ambience: newAmbience(),
    /** The least time seen between a touch and the game hearing of it: see `tapTime`. */
    lag: Infinity,
    drag: { startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false, markX: 0, markY: 0 },
    /** Whether a page lies over the round, which then stands still. */
    covered: false,
    /** While the player picks clothes: the camera, for how long the page has been open, and how high its panel is. */
    mirror: null as ReturnType<typeof newMirror> | null,
    mirrorTime: 0,
    mirrorPanel: 0,
    /** Asked for once the first lesson has been read. */
    after: null as (() => void) | null,
  });
  held.current.covered = sheet !== null;

  /** Where the meter is drawn. The panels put their words round the same place. */
  const bar = useMemo<Bar>(() => {
    const room = width - insets.left - insets.right;
    return { x: insets.left + room / 2, y: height - insets.bottom - 152, width: Math.min(room - 44, 340), height: 22 };
  }, [width, height, insets]);

  /** How much of the picture the panels cover while the player aims: the map keeps the hole clear of them. */
  const band = useMemo<Band>(() => ({ top: (insets.top + 64) / Math.max(height, 1), bottom: (height - bar.y + 112) / Math.max(height, 1) }), [bar, height, insets]);

  useEffect(() => {
    let closed = false;
    const opening = openStage(canvas.current!, land, (done) => {
      if (!closed) setLoading(done);
    }).catch((error: unknown) => {
      console.error(error);
      return null;
    });
    opening.then((opened) => {
      if (closed) return;
      opened?.golfer.wear(save.outfit);
      stage.current = opened;
      setScreen(opened ? 'title' : 'no3d');
    });
    return () => {
      closed = true;
      stage.current = null;
      opening.then((opened) => opened?.dispose());
    };
  }, [canvas, land, save]);

  useEffect(() => {
    if (width > 0) stage.current?.resize(width, height, held.current.pixels);
  }, [width, height, screen === 'loading']);

  const keep = useCallback(() => {
    storage.set(SAVE_KEY, save).catch(() => {
      // The game goes on; the next time may work.
    });
  }, [save]);

  const keepRound = useCallback(() => {
    const play = held.current.play;
    if (!play) return;
    const done = play.round.over ? storage.remove(ROUND_KEY) : storage.set(ROUND_KEY, play.round);
    done.catch(() => {});
  }, []);

  // Wylnn pauses the game when the player opens its menu or leaves the app: a swing is called off, and all is saved.
  useEffect(
    () =>
      onPause(() => {
        const now = held.current;
        if (now.play) stopSwing(now.play);
        hum(now.ambience, null, false);
        keepRound();
        keep();
      }),
    [keep, keepRound],
  );
  // No sound is left behind when the game goes away.
  useEffect(() => {
    const now = held.current;
    return () => hum(now.ambience, null, false);
  }, []);

  useGameLoop((dt) => {
    const now = held.current;
    const picture = stage.current;
    if (!picture || width <= 0) return;
    now.late = dt > LATE ? now.late + dt : Math.max(0, now.late - dt / 2);
    if (now.late > TOO_LATE) {
      now.late = 0;
      if (now.pixels > LEAST_PIXELS) {
        now.pixels = Math.max(LEAST_PIXELS, now.pixels - 0.25);
        picture.resize(width, height, now.pixels);
      } else if (now.detail > LEAST_DETAIL) {
        now.detail = Math.max(LEAST_DETAIL, now.detail - 0.15);
      }
    }
    const play = now.play;
    if (now.mirror) {
      now.mirrorTime += dt;
      showMirror(picture, land, now.mirror, { top: (insets.top + 12) / height, bottom: (now.mirrorPanel + HINT) / height }, now.mirrorTime, dt, now.view);
      return;
    }
    if (screen !== 'play' || !play) {
      // Behind the title the camera goes slowly round a green by the sea.
      now.time += dt;
      const green = land.course.holes[2]!.green;
      showScene(picture, circleView(land, green.x, green.z, 64, 17, now.time * 0.045 + 3.9, now.view), dt);
      hum(now.ambience, null, false);
      return;
    }
    const time = clockNow();
    if (!now.covered) {
      if (now.pending && play.phase === 'aim') setTarget(play, now.pending.x, now.pending.z);
      now.pending = null;
      if (step(play, dt, time)) {
        // A stroke has been written down.
        settings.habit = play.habit;
        settings.lessons += 1;
        keepRound();
        keep();
      }
      playCues(play, settings.sound);
      // The swing is always seen from behind the ball.
      if (play.phase === 'swing') now.angle = 'behind';
    }
    const view = direct(now.director, play, now.angle, now.covered ? 0 : dt, width / height, band);
    showPlay(picture, now.showing, play, view, time, dt, now.director.curtain, bar, now.detail);
    hum(now.ambience, now.covered ? null : play, settings.sound);
    const model = buildHud(play, settings.units, now.angle, headingOf(view), settings.lessons);
    if (model.key !== now.hud) {
      now.hud = model.key;
      setHud(model);
    }
  }, screen === 'title' || screen === 'play');

  // ---- A round begins, goes on, and ends.

  const begin = useCallback(
    (round: Round) => {
      const now = held.current;
      now.play = newPlay(land, round, settings.habit);
      now.director = newDirector();
      now.showing = newShowing();
      now.angle = 'behind';
      now.pending = null;
      now.hud = '';
      setBest(false);
      setHud(null);
      setSheet(null);
      setScreen('play');
    },
    [land, settings],
  );

  const startNew = useCallback(() => {
    haptics.selection();
    const go = () => {
      const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
      const round = newRound(setupFor(settings, seed), land);
      save.playing = settings.holes;
      keep();
      storage.set(ROUND_KEY, round).catch(() => {});
      setResume(null);
      begin(round);
    };
    // Who has never swung reads how it is done first.
    if (settings.lessons === 0 && save.rounds === 0) {
      held.current.after = go;
      setSheet('how');
    } else {
      go();
    }
  }, [begin, keep, land, save, settings]);

  const next = useCallback(() => {
    const play = held.current.play;
    if (!play) return;
    haptics.selection();
    goOn(play);
    if (play.round.over) {
      setBest(recordRound(save, play.round, save.playing));
      keep();
    }
    keepRound();
  }, [keep, keepRound, save]);

  const leave = useCallback(() => {
    const now = held.current;
    haptics.selection();
    if (now.play && !now.play.round.over) {
      stopSwing(now.play);
      keepRound();
      setResume(now.play.round);
    }
    now.play = null;
    hum(now.ambience, null, false);
    setSheet(null);
    setHud(null);
    setScreen('title');
  }, [keepRound]);

  const change = useCallback(
    (next: Partial<Settings>) => {
      Object.assign(settings, next);
      haptics.selection();
      keep();
      held.current.hud = '';
      setVersion((current) => current + 1);
    },
    [keep, settings],
  );

  const openOutfit = useCallback(() => {
    haptics.selection();
    held.current.mirror = newMirror();
    held.current.mirrorTime = 0;
    setSheet('outfit');
  }, []);

  const closeOutfit = useCallback(() => {
    haptics.selection();
    held.current.mirror = null;
    setSheet(null);
  }, []);

  const wear = useCallback(
    (next: Partial<Outfit>) => {
      Object.assign(save.outfit, next);
      stage.current?.golfer.wear(save.outfit);
      haptics.selection();
      keep();
      setVersion((current) => current + 1);
    },
    [keep, save],
  );

  // ---- The player's hands.

  /**
   * The moment a finger came down, on the clock of the game. The phone says when it felt the finger; the game
   * hears of it a little later, and how much later differs from tap to tap. The least delay seen so far is
   * what the two clocks are apart, and with it every tap is put where it belongs.
   */
  const tapTime = useCallback((event: GestureResponderEvent): number => {
    const now = held.current;
    const heard = clockNow();
    const felt = event.nativeEvent.timestamp / 1000;
    if (!(felt > 0)) return heard;
    if (heard - felt < now.lag) now.lag = heard - felt;
    const at = felt + now.lag;
    return at <= heard && heard - at < 0.25 ? at : heard;
  }, []);

  const swing = useCallback(
    (event: GestureResponderEvent) => {
      const now = held.current;
      const play = now.play;
      if (!play || now.covered || (play.phase !== 'aim' && play.phase !== 'swing')) return;
      // The swing is for the mark the player sees.
      if (play.phase === 'aim' && now.pending) setTarget(play, now.pending.x, now.pending.z);
      now.pending = null;
      tap(play, tapTime(event));
      playCues(play, settings.sound);
    },
    [settings, tapTime],
  );

  const actions = useMemo(() => {
    const during = (act: (play: Play) => void) => () => {
      const play = held.current.play;
      if (!play || play.phase !== 'aim') return;
      held.current.pending = null;
      act(play);
      haptics.selection();
    };
    return {
      onClub: (longer: boolean) => during((play) => stepClub(play, longer))(),
      onType: during((play) => {
        const types = typesHere(play);
        setType(play, types[(types.indexOf(play.type) + 1) % types.length]!);
      }),
      // Straight, then a draw, then a fade.
      onShape: during((play) => setCurve(play, play.curve === 0 ? -1 : play.curve < 0 ? 1 : 0)),
      onCaddie: during((play) => askCaddie(play)),
      onAngle: during(() => {
        held.current.angle = held.current.angle === 'behind' ? 'above' : 'behind';
      }),
      onMenu: () => {
        const play = held.current.play;
        if (!play || play.phase === 'swing') return;
        haptics.selection();
        setSheet('pause');
      },
      onSkip: () => {
        if (held.current.play) skipIntro(held.current.play);
      },
    };
  }, []);

  /** A finger on the course: it moves the mark. */
  const touch = useCallback(
    (event: GestureResponderEvent, kind: 'grant' | 'move' | 'release') => {
      const now = held.current;
      const play = now.play;
      const finger = event.nativeEvent;
      const drag = now.drag;
      if (now.mirror) {
        if (kind !== 'grant') now.mirror.turn -= (finger.pageX - drag.lastX) * SPIN;
        drag.lastX = finger.pageX;
        return;
      }
      if (!play) return;
      const aspect = width / height;
      if (kind === 'grant') {
        drag.startX = drag.lastX = finger.pageX;
        drag.startY = drag.lastY = finger.pageY;
        drag.moved = false;
        // Where the mark is on the picture now: from above, it goes with the finger from there.
        const mark = now.pending ?? play.target;
        const seen = onScreen(now.director.view, aspect, mark.x, land.heightAt(mark.x, mark.z), mark.z);
        drag.markX = (seen.x * 0.5 + 0.5) * width;
        drag.markY = (0.5 - seen.y * 0.5) * height;
        return;
      }
      if (play.phase === 'intro') {
        if (kind === 'release') skipIntro(play);
        return;
      }
      if (play.phase !== 'aim') return;
      const dx = finger.pageX - drag.lastX;
      const dy = finger.pageY - drag.lastY;
      drag.lastX = finger.pageX;
      drag.lastY = finger.pageY;
      if (!drag.moved && Math.hypot(finger.pageX - drag.startX, finger.pageY - drag.startY) > DRAG_START) drag.moved = true;
      if (now.angle === 'above') {
        // From above the mark goes where the finger goes, and a tap puts it under the finger.
        const tapped = kind === 'release' && !drag.moved;
        if (!drag.moved && !tapped) return;
        const x = tapped ? finger.pageX : drag.markX + finger.pageX - drag.startX;
        const y = tapped ? finger.pageY : drag.markY + finger.pageY - drag.startY;
        const spot = pick(now.director.view, aspect, land, (x / width) * 2 - 1, 1 - (y / height) * 2);
        if (spot) now.pending = spot;
        return;
      }
      if (!drag.moved || kind === 'release') return;
      // From behind the ball: sideways turns the shot, up and down makes it longer and shorter.
      const from = play.round.ball;
      const mark = now.pending ?? play.target;
      const heading = headingTo(from, mark) + dx * TURN;
      const putt = play.club === 'P';
      const far = Math.min(putt ? 70 : 420, Math.max(putt ? 0.3 : 3, distance(from, mark) * Math.exp(-dy * STRETCH)));
      now.pending = { x: from.x + Math.sin(heading) * far, z: from.z - Math.cos(heading) * far };
    },
    [height, land, width],
  );

  const play = held.current.play;
  const card = screen === 'play' && play && hud?.phase === 'holeDone' ? play.card : null;
  const over = screen === 'play' && play !== null && hud?.phase === 'roundDone';

  return (
    <View style={StyleSheet.absoluteFill}>
      <View
        testID="course"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => (screen === 'play' && sheet === null) || sheet === 'outfit'}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => touch(event, 'grant')}
        onResponderMove={(event) => touch(event, 'move')}
        onResponderRelease={(event) => touch(event, 'release')}
      >
        <Canvas ref={canvas} style={StyleSheet.absoluteFill} pointerEvents="none" />
      </View>
      {screen === 'play' && hud && sheet === null ? <Hud model={hud} insets={insets} width={width} height={height} bar={bar} onSwing={swing} {...actions} /> : null}
      {card && play && sheet === null ? <HoleCard round={play.round} card={card} pars={pars} insets={insets} onNext={next} /> : null}
      {over && play && sheet === null ? <RoundCard round={play.round} holes={save.playing} pars={pars} units={settings.units} best={best} insets={insets} onAgain={startNew} onHome={leave} /> : null}
      {screen === 'loading' || (screen === 'title' && sheet === null) ? (
        <Title
          insets={insets}
          width={width}
          loading={screen === 'loading' ? loading : null}
          save={save}
          resume={resume}
          onResume={() => {
            haptics.selection();
            if (resume) begin(resume);
          }}
          onNew={() => {
            haptics.selection();
            setSheet('setup');
          }}
          onOutfit={openOutfit}
          onHow={() => {
            haptics.selection();
            setSheet('how');
          }}
        />
      ) : null}
      {screen === 'no3d' ? <NoPicture /> : null}
      {sheet === 'setup' ? <Setup insets={insets} settings={settings} onChange={change} onStart={startNew} onBack={() => setSheet(null)} /> : null}
      {sheet === 'outfit' ? (
        <Wardrobe
          insets={insets}
          outfit={save.outfit}
          onWear={wear}
          onPart={(part) => {
            if (held.current.mirror) held.current.mirror.part = part;
          }}
          onHigh={(high) => {
            held.current.mirrorPanel = high;
          }}
          onDone={closeOutfit}
        />
      ) : null}
      {sheet === 'pause' && play ? (
        <Pause
          insets={insets}
          round={play.round}
          pars={pars}
          settings={settings}
          canRelief={hud?.canRelief === true}
          onChange={change}
          onResume={() => {
            haptics.selection();
            setSheet(null);
          }}
          onRelief={() => {
            if (takeRelief(play)) {
              haptics.notify('warning');
              keepRound();
            }
            setSheet(null);
          }}
          onHow={() => setSheet('how')}
          onQuit={leave}
        />
      ) : null}
      {sheet === 'how' ? (
        <How
          insets={insets}
          onBack={() => {
            haptics.selection();
            const after = held.current.after;
            held.current.after = null;
            if (after) after();
            else setSheet(screen === 'play' ? 'pause' : null);
          }}
        />
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// The game

/** What the phone has kept from the last visit. */
interface Kept {
  land: Land;
  save: Save;
  round: Round | null;
}

export function Game() {
  // The size of the game's own view. The window is only a first guess: the view is laid out after that.
  const window = useWindowDimensions();
  const [laidOut, setLaidOut] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = laidOut ?? window;
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setLaidOut((current) => (current && current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight }));
  }, []);
  const insets = useSafeAreaInsets();

  const [kept, setKept] = useState<Kept | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    // Save data that cannot be read is treated as no save data.
    const quiet = (key: string): Promise<unknown> => storage.get(key).catch(() => null);
    Promise.all([readAsset(landFile), quiet(SAVE_KEY), quiet(ROUND_KEY)])
      .then(([bytes, save, round]) => {
        if (cancelled) return;
        const land = readLand(bytes);
        const kept = readSave(save);
        let stored = readRound(round, land);
        if (stored?.over) {
          // The game went away on the card of the last hole: the round still counts.
          recordRound(kept, stored, kept.playing);
          storage.set(SAVE_KEY, kept).catch(() => {});
          storage.remove(ROUND_KEY).catch(() => {});
          stored = null;
        }
        setKept({ land, save: kept, round: stored });
      })
      .catch((error: unknown) => {
        // Without the course there is nothing to play: say so, and do not leave a dark screen.
        console.error(error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={styles.screen} onLayout={measure}>
      {kept ? <Course land={kept.land} save={kept.save} stored={kept.round} width={width} height={height} insets={insets} /> : null}
      {failed && !kept ? <NoCourse /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: INK,
  },
});

