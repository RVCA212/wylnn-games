/** Five small steps for the first rides. Each stays until it was done. */
import type { Sim, SimEvent } from '../core/sim';

export const LESSONS = [
  'Before the jump: drag your right thumb to the side and hold it, so your body winds up',
  'Right before the lip: flick your right thumb to the opposite side',
  'In the air: hold one of the mittens to grab a ski',
  'Turn with your left thumb',
  'Ride up onto a rail and slide it all the way. You can start at Rails in the menu',
] as const;

export interface Coach {
  /** Which step comes next. 5: all are done. */
  step: number;
  turned: number;
}

export const lessonOf = ({ step }: Coach): string | null => LESSONS[step] ?? null;

/** True when a step was just done. */
export function watch(coach: Coach, sim: Sim, dt: number, events: readonly SimEvent[]): boolean {
  if (coach.step >= LESSONS.length) return false;
  const { ctrl, input } = sim;
  const before = coach.step;
  if (coach.step === 0 && Math.abs(ctrl.twist ?? 0) + Math.abs(ctrl.fold ?? 0) > 0.6 && ctrl.grounded) coach.step = 1;
  else if (coach.step === 1 && ctrl.airT > 0.3 && ctrl.throwT < 1.2) coach.step = 2;
  else if (coach.step === 2 && events.some(({ type }) => type === 'grab')) coach.step = 3;
  else if (coach.step === 3 && Math.abs(input.lean) > 0.35 && ctrl.speed > 2 && ctrl.grounded) {
    coach.turned += dt;
    if (coach.turned > 0.8) coach.step = 4;
  } else if (coach.step === 4 && events.some(({ type }) => type === 'rail')) coach.step = 5;
  return coach.step !== before;
}
