/** Which files belong to which run, and to which time of the day. */
import { readAsset } from '@wylnn/sdk';
import airline from '../assets/runs/airline.glb';
import airlineLight from '../assets/runs/airline.jpg';
import firstChair from '../assets/runs/first-chair.glb';
import firstChairLight from '../assets/runs/first-chair.jpg';
import glacierMile from '../assets/runs/glacier-mile.glb';
import glacierMileLight from '../assets/runs/glacier-mile.jpg';
import hairpins from '../assets/runs/hairpins.glb';
import hairpinsLight from '../assets/runs/hairpins.jpg';
import homeRun from '../assets/runs/home-run.glb';
import homeRunLight from '../assets/runs/home-run.jpg';
import lastLight from '../assets/runs/last-light.glb';
import lastLightLight from '../assets/runs/last-light.jpg';
import newSnow from '../assets/runs/new-snow.glb';
import newSnowLight from '../assets/runs/new-snow.jpg';
import ridgeLine from '../assets/runs/ridge-line.glb';
import ridgeLineLight from '../assets/runs/ridge-line.jpg';
import spruceAlley from '../assets/runs/spruce-alley.glb';
import spruceAlleyLight from '../assets/runs/spruce-alley.jpg';
import wolfGully from '../assets/runs/wolf-gully.glb';
import wolfGullyLight from '../assets/runs/wolf-gully.jpg';
import alpenglow from '../assets/sky/alpenglow.jpg';
import alpenglowBack from '../assets/sky/alpenglow-back.jpg';
import alpenglowTop from '../assets/sky/alpenglow-top.jpg';
import golden from '../assets/sky/golden.jpg';
import goldenBack from '../assets/sky/golden-back.jpg';
import goldenTop from '../assets/sky/golden-top.jpg';
import morning from '../assets/sky/morning.jpg';
import morningBack from '../assets/sky/morning-back.jpg';
import morningTop from '../assets/sky/morning-top.jpg';
import type { Scenery } from './render/stage';
import { unpackPlace, type Place } from './world/place';
import type { RunPlan } from './world/runs';

const RUN_FILES: Record<string, { ground: number; light: number }> = {
  'first-chair': { ground: firstChair, light: firstChairLight },
  'spruce-alley': { ground: spruceAlley, light: spruceAlleyLight },
  'glacier-mile': { ground: glacierMile, light: glacierMileLight },
  'ridge-line': { ground: ridgeLine, light: ridgeLineLight },
  'last-light': { ground: lastLight, light: lastLightLight },
  'new-snow': { ground: newSnow, light: newSnowLight },
  'wolf-gully': { ground: wolfGully, light: wolfGullyLight },
  hairpins: { ground: hairpins, light: hairpinsLight },
  airline: { ground: airline, light: airlineLight },
  'home-run': { ground: homeRun, light: homeRunLight },
};
const SKIES: Record<string, { front: number; back: number; top: number }> = {
  morning: { front: morning, back: morningBack, top: morningTop },
  golden: { front: golden, back: goldenBack, top: goldenTop },
  alpenglow: { front: alpenglow, back: alpenglowBack, top: alpenglowTop },
};

const places = new Map<string, Promise<Place>>();

/** Everything that the stage needs for a run. */
export async function sceneryOf(run: RunPlan): Promise<Scenery> {
  const { ground, light } = RUN_FILES[run.id]!;
  let place = places.get(run.id);
  if (!place) {
    place = readAsset(ground).then(unpackPlace);
    places.set(run.id, place);
    // The next time it is read again.
    place.catch(() => places.delete(run.id));
  }
  return { place: await place, light, ...SKIES[run.mood]! };
}
