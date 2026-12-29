/**
 * What the panels over the course say, worked out from the round. The panels show a model and decide
 * nothing. A model has a `key`: the panels are only drawn again when it changes.
 */
import type { Angle } from '../sim/camera';
import { distance, headingTo } from '../sim/aim';
import { clubOf, TYPE_NAMES, type ClubId, type Contact, type ShotType } from '../sim/clubs';
import { clubsHere, lieOf, surfaceName, typesHere, type Phase, type Play } from '../sim/play';
import { canReplay, toPar, totals } from '../sim/round';
import { far, hill, near, percent, windSpeed, type Units } from './format';

export interface HudModel {
  key: string;
  phase: Phase;
  angle: Angle;
  holeNumber: number;
  par: number;
  holeName: string;
  holeLength: string;
  /** Which stroke of the hole comes next. */
  stroke: number;
  /** The score of the round so far against par, and how many holes are done. */
  total: string;
  thru: number;
  toPin: string;
  lie: string;
  /** The lie costs distance. */
  lieBad: boolean;
  club: string;
  clubId: ClubId;
  /** How far the shot is meant to go: to the mark. */
  carry: string;
  /** What makes the shot to the mark longer or shorter than it looks: "9 ft uphill · plays 271 yd". */
  markNote: string;
  canLonger: boolean;
  canShorter: boolean;
  type: ShotType;
  types: Array<{ id: ShotType; name: string }>;
  /** -1 draw, 0 straight, 1 fade. Null for a putt. */
  shape: number | null;
  /** The caddie's club and mark are no longer what is set. */
  changed: boolean;
  windSpeed: string;
  /** Where the wind blows to on the picture, in degrees clockwise from straight up. */
  windTurn: number;
  /** The wind as the golfer over this shot feels it: HELPING, AGAINST, FROM LEFT, FROM RIGHT or CALM. */
  windWord: string;
  tip: string;
  hint: string;
  /** The power of the meter at the mark, for the label over it. */
  targetPower: number;
  /** Words about the swing just made, and whether they are good news (1), bad news (-1) or neither. */
  swing: { title: string; detail: string; tone: number } | null;
  /** Words about where the ball ended. */
  result: { title: string; detail: string; tone: number } | null;
  /** While the ball is on its way: how far it has gone. */
  going: string;
  canRelief: boolean;
}

/** What golfers call a strike, by how it was timed: early closes the club face, late leaves it open. */
function strikeName(contact: Contact, early: boolean, putt: boolean): string {
  if (contact === 'perfect') return 'Perfect';
  if (contact === 'good') return 'Good';
  if (contact === 'fat') return 'Fat';
  if (contact === 'thin') return 'Thin';
  if (contact === 'fair' || putt) return early ? 'Pulled' : 'Pushed';
  return early ? 'Hooked' : 'Sliced';
}

/** A word or two about how the swing was timed. */
function swingWords(play: Play): { title: string; detail: string; tone: number } | null {
  const swing = play.lastSwing;
  if (!swing) return null;
  const putt = play.club === 'P';
  const early = swing.timing < 0;
  let title = strikeName(swing.contact, early, putt);
  let tone = swing.contact === 'perfect' ? 1 : swing.contact === 'good' ? 0.4 : swing.contact === 'fair' ? -0.3 : -1;
  let detail = '';
  if (swing.missed) {
    title = 'Too late';
    detail = 'Tap as the line reaches the ball';
    tone = -1;
  } else if (swing.contact === 'fat') {
    detail = 'Much too early: ground before ball';
  } else if (swing.contact === 'thin') {
    detail = 'Much too late: caught the top of the ball';
  } else if (swing.contact !== 'perfect') {
    detail = early ? (putt ? 'Early: pulled left' : 'Early: face closed, going left') : putt ? 'Late: pushed right' : 'Late: face open, going right';
  }
  // The power, when it is not what was wanted.
  const off = swing.power - swing.wanted;
  if (Math.abs(off) > 0.015) {
    const words = `${percent(Math.abs(off) / Math.max(swing.wanted, 0.05))} ${off > 0 ? 'too hard' : 'too soft'}`;
    detail = detail ? `${detail} · ${words}` : words;
    if (swing.contact === 'perfect' && Math.abs(off) > 0.06) tone = 0.4;
  }
  return { title, detail, tone };
}

/** What the caddie would say about this shot, in a line. */
function tipFor(play: Play, units: Units): string {
  const { lie, level } = play;
  const surface = lieOf(play);
  if (play.club === 'P') {
    if (level.puttPreview >= 1) return 'The line shows the break. Roll it to the mark.';
    return level.puttPreview > 0 ? 'The beads run downhill. Aim uphill of the hole.' : 'Read the beads on the green: they run downhill.';
  }
  if (surface === 'sand') return play.type === 'splash' ? 'Splash it out: the sand carries the ball.' : 'Sand: a clean strike or it stays in.';
  if (surface === 'fescue') return 'Tall grass: take a short club and get out.';
  if (surface === 'rough') return 'Rough: less distance, less spin. It will run.';
  if (Math.abs(lie.tilt) > 0.045) return lie.tilt > 0 ? 'Ball above your feet: it will draw left.' : 'Ball below your feet: it will fade right.';
  if (Math.abs(lie.rise) > 0.05) return lie.rise > 0 ? 'Uphill lie: flies higher and shorter.' : 'Downhill lie: flies lower and runs.';
  if (play.round.strokes === 0) return play.hole.tip;
  if (!level.windInPreview && play.wind.speed > 2.5) return `Wind ${windSpeed(play.wind.speed, units)}: the line does not allow for it.`;
  return '';
}

/** The wind in a golfer's word, for a shot in a direction. */
function windWord(play: Play, shotHeading: number): string {
  if (play.wind.speed < 0.4) return 'CALM';
  // Where the wind blows to, against where the ball is sent: 0 is from behind, half a turn is in the face.
  const turn = Math.atan2(Math.sin(play.wind.heading - shotHeading), Math.cos(play.wind.heading - shotHeading));
  if (Math.abs(turn) < Math.PI / 4) return 'HELPING';
  if (Math.abs(turn) > (Math.PI * 3) / 4) return 'AGAINST';
  return turn > 0 ? 'FROM LEFT' : 'FROM RIGHT';
}

function hintFor(play: Play, lessons: number): string {
  if (lessons >= 8) return '';
  if (play.phase === 'aim') return lessons < 2 ? 'Drag to aim. Then tap SWING.' : 'Three taps: start, power, strike';
  if (play.phase === 'swing') {
    if (play.meter.phase === 'back') return 'Tap at the gold mark';
    if (play.meter.phase === 'down') return 'Tap as it reaches the ball';
  }
  return '';
}

/**
 * The model for this moment. `viewHeading` is the direction the camera looks in on the map,
 * and `lessons` how many swings the player has made so far.
 */
export function buildHud(play: Play, units: Units, angle: Angle, viewHeading: number, lessons: number): HudModel {
  const { round, hole, pin, land } = play;
  const done = totals(round.cards);
  const putt = play.club === 'P';
  const ball = round.ball;
  const toPin = distance(ball, pin);
  const onGreen = land.surfaceAt(ball.x, ball.z) === 'green';
  const surface = lieOf(play);
  const clubs = clubsHere(play);
  const at = clubs.indexOf(play.club);
  const markFar = distance(ball, play.target);
  const climb = land.heightAt(play.target.x, play.target.z) - land.heightAt(ball.x, ball.z);
  // The wind as the camera sees it, in steps, so that the arrow does not make the panels draw all the time.
  const turn = Math.round((((play.wind.heading - viewHeading) * 180) / Math.PI) / 5) * 5;
  const plays = !putt && play.type === 'full' && Math.abs(play.aim.plays - markFar) >= 2.5 ? `plays ${far(play.aim.plays, units)}` : '';
  const slope = Math.abs(climb) >= 0.6 && !putt ? hill(climb, units) : '';
  const markNote = [slope, plays].filter(Boolean).join(' · ');
  let result: HudModel['result'] = null;
  if (play.phase === 'result' && play.told) {
    const told = play.told;
    const parts: string[] = [];
    if (told.detail) parts.push(told.detail);
    const outcome = play.outcome?.kind;
    if (outcome === 'play') {
      parts.push(putt ? near(play.carried, units) : far(play.carried, units));
      const left = distance(round.ball, pin);
      parts.push(`${land.surfaceAt(round.ball.x, round.ball.z) === 'green' ? near(left, units) : far(left, units)} to the hole`);
    }
    result = { title: told.title, detail: parts.join(' · '), tone: told.good };
  }
  const moving = play.phase === 'flight';
  const gone = moving ? distance(play.shotFrom, play.ball) : 0;
  const model: Omit<HudModel, 'key'> = {
    phase: play.phase,
    angle,
    holeNumber: hole.index + 1,
    par: hole.par,
    holeName: hole.name,
    holeLength: far(hole.length, units),
    stroke: round.strokes + 1,
    total: done.holes > 0 ? toPar(done.strokes, done.par) : 'E',
    thru: done.holes,
    toPin: onGreen ? near(toPin, units) : far(toPin, units),
    lie: surfaceName(surface),
    lieBad: surface === 'rough' || surface === 'fescue' || surface === 'sand',
    club: clubOf(play.club).name,
    clubId: play.club,
    carry: putt ? near(markFar, units) : far(markFar, units),
    markNote: markNote.charAt(0).toUpperCase() + markNote.slice(1),
    canLonger: at > 0,
    canShorter: at >= 0 && at < clubs.length - 1,
    type: play.type,
    types: typesHere(play).map((id) => ({ id, name: TYPE_NAMES[id] })),
    shape: putt ? null : play.curve,
    changed: play.ownClub || play.curve !== 0 || distance(play.target, play.advice.target) > 0.6,
    windSpeed: windSpeed(play.wind.speed, units),
    windTurn: ((turn % 360) + 360) % 360,
    windWord: putt ? 'WIND' : windWord(play, headingTo(ball, play.target)),
    tip: play.phase === 'aim' ? tipFor(play, units) : '',
    hint: hintFor(play, lessons),
    targetPower: Math.round(play.plan.power * 200) / 200,
    swing: play.phase === 'flight' || (play.phase === 'swing' && play.impactAt !== null) ? swingWords(play) : null,
    result,
    going: moving && gone > 1 ? (putt ? near(gone, units) : far(gone, units)) : '',
    canRelief: play.phase === 'aim' && canReplay(round),
  };
  return { ...model, key: JSON.stringify(model) + play.meter.phase };
}
