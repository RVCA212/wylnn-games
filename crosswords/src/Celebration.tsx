import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { audio, haptics, useGameLoop, useGamePaused } from '@wylnn/sdk';
import cheer from '../assets/celebration.mp3';

type ConfettiPiece = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  sizeW: number;
  sizeH: number;
  /** Which of the vibe's confetti colors, counted on past the last one. */
  color: number;
  rotation: number;
  vRot: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  delay: number;
  shape: 'rect' | 'ribbon' | 'circle';
};

type Ladybug = {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  turnRate: number;
  turnFreq: number;
  turnPhase: number;
  size: number;
  legPhase: number;
  delay: number;
  tint: string;
};

const LADYBUG_TINTS = ['#E62B2B', '#D92323', '#EF3B2D', '#CC1F28'];

/** How long the ladybugs stay after the last piece of confetti has left the screen, with their fade-out, in seconds. */
const LINGER = 1;
const FADE = 0.4;

function createConfetti(width: number, height: number): ConfettiPiece[] {
  const pieces: ConfettiPiece[] = [];
  const count = 84;
  for (let i = 0; i < count; i++) {
    const wave = i < 52 ? 0 : 1;
    const emitter = i % 3;
    const startX =
      wave === 0
        ? emitter === 0
          ? width * (0.1 + Math.random() * 0.25)
          : emitter === 1
            ? width * (0.38 + Math.random() * 0.24)
            : width * (0.65 + Math.random() * 0.25)
        : Math.random() * width;
    const startY = wave === 0 ? -12 - Math.random() * 40 : -20 - Math.random() * 60;
    const spreadX =
      wave === 0
        ? (emitter === 0 ? 70 : emitter === 2 ? -70 : 0) + (Math.random() - 0.5) * 260
        : (Math.random() - 0.5) * 160;
    const vy = wave === 0 ? 110 + Math.random() * 230 : 90 + Math.random() * 190;
    const shapeRoll = Math.random();
    const shape: ConfettiPiece['shape'] = shapeRoll < 0.5 ? 'rect' : shapeRoll < 0.8 ? 'ribbon' : 'circle';
    const base = 7 + Math.random() * 6;
    pieces.push({
      id: i,
      x: startX,
      y: startY,
      vx: spreadX,
      vy: Math.min(vy, height * 0.45),
      sizeW: shape === 'ribbon' ? base * 0.55 : base,
      sizeH: shape === 'ribbon' ? base * 1.9 : shape === 'circle' ? base : base * 0.65,
      color: i,
      rotation: Math.random() * 360,
      vRot: (Math.random() - 0.5) * 340,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 2 + Math.random() * 3,
      swayAmp: 22 + Math.random() * 38,
      delay: wave === 0 ? Math.random() * 0.25 : 0.65 + Math.random() * 0.55,
      shape,
    });
  }
  return pieces;
}

function createLadybugs(width: number, height: number): Ladybug[] {
  const bugs: Ladybug[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const edge = i % 4; // 0: left, 1: right, 2: bottom, 3: top
    const size = 34 + (i % 4) * 4.5;
    let x = 0;
    let y = 0;
    let angle = 0;

    if (edge === 0) {
      x = -size;
      y = height * (0.18 + ((i * 0.23) % 0.65));
      angle = (Math.random() - 0.5) * 0.55;
    } else if (edge === 1) {
      x = width + size;
      y = height * (0.16 + ((i * 0.29) % 0.66));
      angle = Math.PI + (Math.random() - 0.5) * 0.55;
    } else if (edge === 2) {
      x = width * (0.15 + ((i * 0.27) % 0.7));
      y = height + size;
      angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    } else {
      x = width * (0.18 + ((i * 0.31) % 0.64));
      y = -size;
      angle = Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    }

    bugs.push({
      id: i,
      x,
      y,
      angle,
      speed: 78 + (i % 3) * 24 + Math.random() * 20,
      turnRate: 0.55 + Math.random() * 0.75,
      turnFreq: 0.9 + Math.random() * 1.1,
      turnPhase: Math.random() * Math.PI * 2,
      size,
      legPhase: Math.random() * Math.PI * 2,
      delay: i * 0.26,
      tint: LADYBUG_TINTS[i % LADYBUG_TINTS.length]!,
    });
  }
  return bugs;
}

function LadybugView({ bug }: { bug: Ladybug }) {
  const s = bug.size;
  const headingDeg = (bug.angle * 180) / Math.PI + 90;
  const strideA = Math.sin(bug.legPhase) * 14;
  const strideB = Math.sin(bug.legPhase + Math.PI) * 14;
  const wobble = Math.sin(bug.legPhase * 0.5) * 2.5;
  const bodyW = s * 0.76;
  const bodyH = s * 0.88;
  const headW = s * 0.42;
  const headH = s * 0.28;
  const legLen = s * 0.32;
  const legThick = Math.max(1.8, s * 0.055);
  const spotSize = s * 0.125;

  return (
    <View
      style={{
        position: 'absolute',
        left: bug.x - s / 2,
        top: bug.y - s / 2,
        width: s,
        height: s,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Rotating ladybug body */}
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: `${headingDeg + wobble}deg` }],
        }}
      >
        {/* 6 animated legs */}
        {[
          { side: -1, yOff: -bodyH * 0.2, baseAngle: -28, swing: strideA },
          { side: -1, yOff: 0, baseAngle: 0, swing: strideB },
          { side: -1, yOff: bodyH * 0.22, baseAngle: 28, swing: strideA },
          { side: 1, yOff: -bodyH * 0.2, baseAngle: 28, swing: strideB },
          { side: 1, yOff: 0, baseAngle: 0, swing: strideA },
          { side: 1, yOff: bodyH * 0.22, baseAngle: -28, swing: strideB },
        ].map((leg, idx) => (
          <View
            key={idx}
            style={{
              position: 'absolute',
              width: legLen,
              height: legThick,
              borderRadius: legThick,
              backgroundColor: '#1E1A1A',
              transform: [
                { translateX: leg.side * (bodyW * 0.45) },
                { translateY: leg.yOff },
                { rotate: `${leg.baseAngle + leg.swing}deg` },
              ],
            }}
          />
        ))}

        {/* Antennae */}
        <View
          style={{
            position: 'absolute',
            top: s * 0.01,
            left: s * 0.35,
            width: Math.max(1.5, s * 0.045),
            height: s * 0.17,
            borderRadius: 2,
            backgroundColor: '#1E1A1A',
            transform: [{ rotate: `${-26 + wobble}deg` }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: s * 0.01,
            right: s * 0.35,
            width: Math.max(1.5, s * 0.045),
            height: s * 0.17,
            borderRadius: 2,
            backgroundColor: '#1E1A1A',
            transform: [{ rotate: `${26 - wobble}deg` }],
          }}
        />

        {/* Black head + pronotum */}
        <View
          style={{
            position: 'absolute',
            top: s * 0.09,
            width: headW,
            height: headH,
            borderRadius: headW * 0.5,
            backgroundColor: '#1B191B',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Two tiny white pronotum dots */}
          <View
            style={{
              position: 'absolute',
              left: headW * 0.16,
              top: headH * 0.25,
              width: headW * 0.18,
              height: headW * 0.18,
              borderRadius: headW * 0.1,
              backgroundColor: '#F5EFE6',
            }}
          />
          <View
            style={{
              position: 'absolute',
              right: headW * 0.16,
              top: headH * 0.25,
              width: headW * 0.18,
              height: headW * 0.18,
              borderRadius: headW * 0.1,
              backgroundColor: '#F5EFE6',
            }}
          />
        </View>

        {/* Red shell */}
        <View
          style={{
            position: 'absolute',
            top: s * 0.21,
            width: bodyW,
            height: bodyH * 0.84,
            borderRadius: bodyW * 0.5,
            backgroundColor: bug.tint,
            overflow: 'hidden',
          }}
        >
          {/* Center wing seam */}
          <View
            style={{
              position: 'absolute',
              left: bodyW / 2 - 1,
              top: 0,
              width: 1.5,
              height: bodyH * 0.84,
              backgroundColor: 'rgba(24, 10, 12, 0.72)',
            }}
          />

          {/* Black spots */}
          {[
            { left: 0.18, top: 0.18, scale: 0.95 },
            { left: 0.66, top: 0.18, scale: 0.95 },
            { left: 0.12, top: 0.46, scale: 1.05 },
            { left: 0.71, top: 0.46, scale: 1.05 },
            { left: 0.25, top: 0.67, scale: 0.88 },
            { left: 0.6, top: 0.67, scale: 0.88 },
            { left: 0.42, top: 0.36, scale: 0.9 },
          ].map((spot, idx) => (
            <View
              key={idx}
              style={{
                position: 'absolute',
                left: bodyW * spot.left,
                top: bodyH * 0.84 * spot.top,
                width: spotSize * spot.scale,
                height: spotSize * spot.scale,
                borderRadius: spotSize,
                backgroundColor: '#191416',
              }}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

export function Celebration({
  celebrationId,
  width,
  height,
  colors,
  onDone,
}: {
  celebrationId: number;
  width: number;
  height: number;
  colors: readonly string[];
  onDone: () => void;
}) {
  const paused = useGamePaused();
  const elapsedRef = useRef(0);
  const endRef = useRef(Infinity);
  const confettiRef = useRef<ConfettiPiece[]>([]);
  const bugsRef = useRef<Ladybug[]>([]);
  const doneRef = useRef(false);
  const [, setFrame] = useState(0);

  useEffect(() => {
    elapsedRef.current = 0;
    endRef.current = Infinity;
    doneRef.current = false;
    confettiRef.current = createConfetti(width, height);
    bugsRef.current = createLadybugs(width, height);
    setFrame((f) => f + 1);

    const sound = audio.play(cheer);

    // Celebratory vibration sequence
    haptics.notify('success');
    const timers = [
      setTimeout(() => haptics.impact('heavy'), 130),
      setTimeout(() => haptics.impact('medium'), 270),
      setTimeout(() => haptics.impact('light'), 410),
      setTimeout(() => haptics.impact('heavy'), 600),
      setTimeout(() => haptics.notify('success'), 820),
      setTimeout(() => haptics.impact('medium'), 1050),
      setTimeout(() => haptics.impact('light'), 1280),
    ];

    return () => {
      for (const timer of timers) clearTimeout(timer);
      // Leaving the puzzle early cuts the cheer; a celebration that ran to its end lets it ring out.
      if (!doneRef.current) sound.stop();
    };
  }, [celebrationId, width, height]);

  useGameLoop((dt) => {
    if (doneRef.current) return;
    elapsedRef.current += dt;
    const t = elapsedRef.current;

    for (const p of confettiRef.current) {
      if (t < p.delay) continue;
      p.vy += 320 * dt;
      p.vx *= Math.pow(0.92, dt * 60);
      p.x += (p.vx + Math.sin(p.swayPhase + t * p.swaySpeed) * p.swayAmp) * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
    }

    for (const b of bugsRef.current) {
      if (t < b.delay) continue;
      const bt = t - b.delay;
      b.angle += Math.sin(bt * b.turnFreq + b.turnPhase) * b.turnRate * dt;
      b.x += Math.cos(b.angle) * b.speed * dt;
      b.y += Math.sin(b.angle) * b.speed * dt;
      b.legPhase += dt * (b.speed * 0.24);
    }

    if (endRef.current === Infinity && confettiRef.current.every((p) => p.y > height + 40)) {
      endRef.current = t + LINGER;
    }

    if (t >= endRef.current) {
      doneRef.current = true;
      onDone();
      return;
    }

    setFrame((f) => f + 1);
  }, !paused && celebrationId > 0);

  const t = elapsedRef.current;
  const fadeOut = Math.min(1, Math.max(0, (endRef.current - t) / FADE));

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fadeOut }]}>
      {confettiRef.current.map((p) => {
        if (t < p.delay || p.y > height + 40) return null;
        return (
          <View
            key={p.id}
            style={{
              position: 'absolute',
              left: p.x,
              top: p.y,
              width: p.sizeW,
              height: p.sizeH,
              backgroundColor: colors[p.color % colors.length],
              borderRadius: p.shape === 'circle' ? p.sizeW / 2 : 1.5,
              transform: [{ rotate: `${p.rotation}deg` }],
            }}
          />
        );
      })}

      {bugsRef.current.map((b) => {
        if (t < b.delay) return null;
        if (b.x < -b.size * 2 || b.x > width + b.size * 2 || b.y < -b.size * 2 || b.y > height + b.size * 2) {
          return null;
        }
        return <LadybugView key={b.id} bug={b} />;
      })}
    </View>
  );
}
