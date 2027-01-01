/**
 * How strong everybody is, and so how hard the game is. The numbers come from the players in test/bots.ts: who only hits the
 * big button should get most of the men and then lose, and who uses everything should win with not much life left.
 *
 * Lives are from 1 down to 0. Times are in seconds, and ways in metres.
 */
export const RULES = {
  /** `tires`: how much less the next man gets of the same swing. `shakes`: the chance that a man on his back falls off. */
  swipe: { from: 0.16, to: 0.31, next: 0.46, reach: 3.0, harm: 0.2, tires: 0.5, back: 1.5, front: 1.0, shakes: 0.08 },
  slam: { rise: 0.16, hit: 0.645, next: 1.0, reach: 4.8, rest: 6.5, high: 0.85, harm: 0.34 },
  charge: { seconds: 0.95, speed: 13.5, rest: 5, harm: 0.25 },
  /** `squeeze`: what a second in his fist takes. */
  grab: { at: 0.2, next: 0.42, reach: 2.1, squeeze: 0.06 },
  throw: { at: 0.345, next: 0.6, speed: 18, harm: 0.8, others: 0.25 },
  roar: { at: 0.42, next: 1.15, scares: 11, near: 5, heals: 0.12, seconds: 9 },
  burst: { at: 0.32, next: 1.05, reach: 5.5, harm: 0.65 },
  /** What a man who already falls takes of a blow. */
  falling: 0.4,
  /** How much the weakest and the strongest man can take. `weak`: the higher it is, the more of them are weak. */
  tough: [0.12, 2.4],
  weak: 1.6,
  /** When fewer than this are left they get tired, and each blow takes more of them: the last one so many times as much. */
  last: { men: 12, harm: 2.2 },
  /** What every man who is out gives the gorilla: how much angrier he gets, and how much life. */
  anger: 0.04,
  heart: 0.0025,
  /** How much stronger he is in his rage, and how much less it hurts him. */
  rage: { strong: 1.6, hard: 0.5 },
  /** This many men on him pull him down, but not again for this long. */
  heap: { men: 7, free: 14, first: 6 },
  /** What the blow of a man takes of the gorilla, and what one takes who hangs on him, twice a second. */
  punch: 0.011,
  bite: 0.003,
  /** That many times as much, at the start and at the worst. */
  fury: [0.45, 2.95],
  /** How many go for him at once, and how many hang on him: at the start, and when it is as bad as it gets. */
  nerve: [8, 20],
  grip: [4, 12],
  worst: 140,
  /** The chance that a man who is close jumps on him, ten times a second, and when he gets there. */
  jumps: 0.3,
  clings: 0.7,
  /** How long until the next group runs at him. */
  wave: [0.9, 0.3],
};
