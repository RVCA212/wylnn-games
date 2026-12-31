/** The files that the mountain comes from. */
import { readAsset } from '@wylnn/sdk';
import massif from '../assets/runs/massif.glb';
import far from '../assets/runs/massif.jpg';
import ground from '../assets/runs/evergreen-3.glb';
import light from '../assets/runs/evergreen-3.jpg';
import back from '../assets/sky/back.jpg';
import front from '../assets/sky/front.jpg';
import top from '../assets/sky/top.jpg';
import type { Scenery } from './render/stage';
import { unpackMassif } from './world/massif';
import { unpackPlace } from './world/place';

/** Everything that the stage needs for the slope. */
export async function readScenery(): Promise<Scenery> {
  const [snow, land] = await Promise.all([readAsset(ground), readAsset(massif)]);
  return { place: unpackPlace(snow), massif: unpackMassif(land), light, far, front, back, top };
}
