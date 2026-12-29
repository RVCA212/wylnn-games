/** A way down, seen from the side: the run while the game loads. What is behind the rider is yellow. */
import { memo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Diamond } from './parts';
import { COLORS } from './theme';

/** From the left to the right and from the top down, both 0 to 1. */
interface Point {
  x: number;
  y: number;
}

const THICK = 4;
const MARK = 15;
const RIDER = 20;
/** Room round the line for the signs on it. */
const EDGE = RIDER;

interface LineProps {
  points: readonly Point[];
  marks: readonly Point[];
  width: number;
  height: number;
  done: boolean;
}

const Line = memo(function Line({ points, marks, width, height, done }: LineProps) {
  return (
    <>
      {points.slice(1).map((to, i) => {
        const from = points[i]!;
        const [x, y] = [(to.x - from.x) * width, (to.y - from.y) * height];
        const long = Math.hypot(x, y) + THICK;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: EDGE + ((from.x + to.x) / 2) * width - long / 2,
              top: EDGE + ((from.y + to.y) / 2) * height - THICK / 2,
              width: long,
              height: THICK,
              borderRadius: THICK / 2,
              backgroundColor: done ? COLORS.yellow : COLORS.ice,
              transform: [{ rotate: `${Math.atan2(y, x)}rad` }],
            }}
          />
        );
      })}
      {marks.map(({ x, y }) => (
        <View key={x} style={{ position: 'absolute', left: EDGE + x * width - MARK / 2, top: EDGE + y * height - MARK / 2 }}>
          <Diamond look={done ? 'full' : 'way'} size={MARK} />
        </View>
      ))}
    </>
  );
});

export interface WayProps {
  /** From the left to the right, all from 0 to 1. */
  points: readonly Point[];
  /** Places on it that get a diamond. */
  marks: readonly Point[];
  width: number;
  height: number;
  /** Where the rider is, 0 to 1. */
  at: Animated.Value;
}

export function Way({ points, marks, width, height, at }: WayProps) {
  const long = EDGE + width;
  const line = { points, marks, width, height };
  // The yellow line is under a window that comes from the left, and stands still behind it.
  const windowX = at.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const lineX = at.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });
  const riderX = at.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  const riderY = at.interpolate({ inputRange: points.map(({ x }) => x), outputRange: points.map(({ y }) => y * height), extrapolate: 'clamp' });
  return (
    <View style={{ width: width + 2 * EDGE, height: height + 2 * EDGE, margin: -EDGE }} pointerEvents="none">
      <Line {...line} done={false} />
      <Animated.View style={[styles.window, { width: long, transform: [{ translateX: windowX }] }]}>
        <Animated.View style={[styles.line, { width: long, transform: [{ translateX: lineX }] }]}>
          <Line {...line} done />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.rider, { transform: [{ translateX: riderX }, { translateY: riderY }] }]}>
        <Diamond look="white" size={RIDER} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  line: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  rider: { position: 'absolute', left: EDGE - RIDER / 2, top: EDGE - RIDER / 2 },
});
