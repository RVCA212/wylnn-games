/** A place to start from: metres to the right, metres down the park, metres a second. */
export interface Spot {
  navn: string;
  x: number;
  s: number;
  v?: number;
  yaw?: number;
}
export interface Park {
  name: string;
  spawns: Spot[];
}
export const PARK: Park;
