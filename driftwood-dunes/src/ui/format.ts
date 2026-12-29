/** Numbers as golfers read them: yards and feet, or metres. */
import { FOOT, YARD } from '../course/math';

export type Units = 'yards' | 'metres';

/** A distance through the air or down a fairway: "152 yd" or "139 m". */
export function far(metres: number, units: Units): string {
  return units === 'yards' ? `${Math.round(metres / YARD)} yd` : `${Math.round(metres)} m`;
}

/** A distance on or round a green: "23 ft" or "7.0 m". Very short ones in inches or centimetres. */
export function near(metres: number, units: Units): string {
  if (units === 'yards') {
    const feet = metres / FOOT;
    if (feet < 1.5) return `${Math.max(1, Math.round(feet * 12))} in`;
    return `${Math.round(feet)} ft`;
  }
  if (metres < 1) return `${Math.max(1, Math.round(metres * 100))} cm`;
  return metres < 10 ? `${metres.toFixed(1)} m` : `${Math.round(metres)} m`;
}

/** The speed of the wind: "12 mph" or "19 km/h". */
export function windSpeed(metresASecond: number, units: Units): string {
  return units === 'yards' ? `${Math.round(metresASecond * 2.23694)} mph` : `${Math.round(metresASecond * 3.6)} km/h`;
}

/** How much higher or lower a place is: "12 ft uphill", "3 m downhill". Nothing for level ground. */
export function hill(metres: number, units: Units): string {
  const value = Math.round(units === 'yards' ? metres / FOOT : metres);
  if (value === 0) return '';
  return `${Math.abs(value)} ${units === 'yards' ? 'ft' : 'm'} ${value > 0 ? 'uphill' : 'downhill'}`;
}

/** A share as a whole number of percent. */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}
