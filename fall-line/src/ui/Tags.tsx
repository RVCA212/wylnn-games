/** Dark tags on the mountain. A thin line goes from each of them to its place. */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { Plate, Word } from './parts';
import { COLORS } from './theme';

export interface Tag {
  /** Its place on the screen, in points. */
  x: number;
  y: number;
  text: string;
  /** 0 plain, 1 good, -1 bad. */
  tone: -1 | 0 | 1;
}

const HIGH = 30;
/** Of tags that would cover each other only the first one stays. */
export const apart = (tags: readonly Tag[]): Tag[] => tags.filter(({ y }, i) => tags.slice(0, i).every((other) => Math.abs(other.y - y) > HIGH + 6));

/** Points from the place to the tag. */
const LINE = 26;

function One({ tag: { x, y, text, tone }, width }: { tag: Tag; width: number }) {
  const [there] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const show = Animated.timing(there, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true });
    show.start();
    return () => show.stop();
  }, [there]);
  // It goes to the side where there is more room.
  const left = x > width * 0.55;
  return (
    <Animated.View style={[styles.tag, { top: y - HIGH / 2, opacity: there }, left ? { right: width - x, flexDirection: 'row-reverse' } : { left: x, flexDirection: 'row' }]} testID="tag">
      <View style={styles.line} />
      <Plate color={COLORS.ink} height={HIGH} pad={7} style={styles.plate}>
        <Word text={text} size={11.5} color={tone > 0 ? COLORS.ahead : tone < 0 ? COLORS.behind : COLORS.white} />
      </Plate>
    </Animated.View>
  );
}

export function Tags({ tags, width }: { tags: readonly Tag[]; width: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {tags.map((tag) => (
        <One key={tag.text} tag={tag} width={width} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { position: 'absolute', alignItems: 'center' },
  line: { width: LINE, height: 2, backgroundColor: COLORS.ink },
  // Its end is slanted, so the line goes in under it a little.
  plate: { marginHorizontal: -4 },
});
