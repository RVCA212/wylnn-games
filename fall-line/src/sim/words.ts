/** Numbers as the player reads them. */

/** A time as on the clock: `35.062`, or `1:02.340` from a minute on. */
export function timeText(millis: number): string {
  const whole = Math.max(0, Math.round(millis));
  const minutes = Math.floor(whole / 60000);
  const rest = whole - minutes * 60000;
  const seconds = Math.floor(rest / 1000);
  const thousandths = String(rest % 1000).padStart(3, '0');
  return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}.${thousandths}` : `${seconds}.${thousandths}`;
}

/** Seconds ahead or behind: `-0.48` or `+0.13`. */
export const gapText = (seconds: number): string => `${seconds < -0.004 ? '-' : seconds > 0.004 ? '+' : ''}${Math.abs(seconds).toFixed(2)}`;

/** A speed in metres a second as the player wants to see it. */
export const speedOf = (speed: number, metric: boolean): number => Math.round(speed * (metric ? 3.6 : 2.23694));

/** `1st`, `2nd`, `3rd`, `4th` and so on. */
export function placeText(rank: number): string {
  const tens = rank % 100;
  const ending = tens > 10 && tens < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th');
  return `${rank}${ending}`;
}
