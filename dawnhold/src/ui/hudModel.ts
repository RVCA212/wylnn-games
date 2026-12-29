/**
 * What the panels and buttons of the match screen show, worked out from the
 * session. The React components only lay this out; they decide nothing.
 */
import {
  BUILDINGS,
  BUILD_MENU,
  ERA_ADVANCE,
  ERA_NAMES,
  LAST_ERA,
  LEVEL_UPS,
  RESOURCES,
  TECHS,
  TICK_RATE,
  TRADE,
  UNITS,
  WORKPLACES,
  nextLevel,
  type Cost,
  type Resource,
  type UnitType,
} from '../sim/defs';
import { isQueued } from '../sim/commands';
import { queueTicksNeeded } from '../sim/step';
import { arrowsOf, fieldRoom, fieldWorkers, isComplete, maxHp, tradeReturn, type Building, type QueueItem, type Unit } from '../sim/world';
import { ATTACK_MOVE_INFO, RALLY_INFO, RELEASE_INFO, SHELTER_INFO, buildingInfo, eraInfo, levelInfo, techInfo, unitInfo, type Info } from './info';
import { missing, selectedBuildingOf, selectedUnitList, type Action, type Session, type Toast } from './session';

export interface CostPart {
  resource: Resource;
  amount: number;
  /** The player does not have this much. */
  short: boolean;
}

/** The popup that is shown while a button is held down. */
export interface ButtonInfo extends Info {
  /** The price, also when the button shows a note in its place. */
  cost: CostPart[];
}

export interface HudButton {
  key: string;
  action: Action;
  label: string;
  /** What it is for, under the label; empty when the label says enough. */
  purpose: string;
  cost: CostPart[];
  /** Shown where the cost would be: the era it needs, "In progress", and so on. */
  note: string;
  /** It cannot be done now. A press says why. */
  dim: boolean;
  /** It is switched on. */
  lit: boolean;
  tone: 'plain' | 'go' | 'stop';
  /** Null when the label says it all: holding the button down is then a normal press. */
  info: ButtonInfo | null;
}

export interface QueueEntry {
  label: string;
  /** 0 to 1 for the item that is being worked on, 0 for those that wait. */
  progress: number;
}

export interface HudModel {
  resources: Record<Resource, number>;
  pop: number;
  popCap: number;
  era: string;
  clock: string;
  /** Settlers with nothing to do, and fighters. */
  idle: number;
  army: number;
  /** The pencil is on: the next drag draws around units. */
  pencil: boolean;
  /** What is selected; empty when nothing is. */
  title: string;
  detail: string;
  /** 0 to 1, or -1 when there is nothing to show. */
  health: number;
  queue: QueueEntry[];
  buttons: HudButton[];
  /** Buttons in a row, or 0 for as many as fit. */
  columns: number;
  /** Tells a new player what can be done with the buttons; empty when there is nothing to tell. */
  hint: string;
  toasts: Toast[];
}

const PLURALS: Record<UnitType, string> = {
  settler: 'Settlers',
  warden: 'Spearmen',
  ranger: 'Archers',
  rider: 'Riders',
  breaker: 'Cannons',
};

function costParts(session: Session, cost: Cost): CostPart[] {
  const stock = session.world.players[session.viewer].resources;
  const parts: CostPart[] = [];
  for (const resource of RESOURCES) {
    const amount = cost[resource] ?? 0;
    if (amount > 0) parts.push({ resource, amount, short: amount > stock[resource] });
  }
  return parts;
}

function button(key: string, action: Action, label: string, extra: Partial<HudButton> = {}): HudButton {
  return { key, action, label, purpose: '', cost: [], note: '', dim: false, lit: false, tone: 'plain', info: null, ...extra };
}

/** A button for something that costs resources and may need a later era. */
function priced(session: Session, key: string, action: Action, label: string, cost: Cost, era: number, about: Info): HudButton {
  const player = session.world.players[session.viewer];
  const parts = costParts(session, cost);
  const info = { ...about, cost: parts };
  if (era > player.era) return button(key, action, label, { note: ERA_NAMES[era] ?? '', dim: true, info });
  return button(key, action, label, { cost: parts, dim: missing(session, cost) !== null, info });
}

/** The same button while its item is in the queue. */
function inProgress(priceTag: HudButton): HudButton {
  return { ...priceTag, cost: [], note: 'In progress', dim: true };
}

function queueLabel(session: Session, building: Building, item: QueueItem): string {
  if (item.kind === 'unit') return UNITS[item.unit].name;
  if (item.kind === 'tech') return TECHS[item.tech].name;
  if (item.kind === 'level') return `Level ${building.level + 1}`;
  return ERA_NAMES[session.world.players[session.viewer].era + 1] ?? 'Next era';
}

function doing(unit: Unit): string {
  switch (unit.order.kind) {
    case 'idle':
      return 'Nothing to do';
    case 'move':
      return 'On the way';
    case 'attack':
      return 'Attacking';
    case 'hunt':
      return unit.targetId !== 0 ? 'Attacking' : 'Searching for enemies';
    case 'build':
      return 'Building';
    case 'shelter':
      return 'Going to hide in the hold';
    case 'gather':
      if (unit.order.fieldId !== 0) return unit.order.resource === 'ore' ? 'Working in a mine' : 'Working a field';
      return `Bringing in ${unit.order.resource}`;
  }
}

function fieldDetail(session: Session, field: Building): string {
  const workers = fieldWorkers(session.world, field).length;
  const room = fieldRoom(field);
  if (workers === 0) return `No settler here. Select one, then tap the ${field.type}.`;
  return room === 1 ? 'A settler works here.' : `${workers} of ${room} settlers work here.`;
}

function holdDetail(hold: Building): string {
  const count = hold.sheltered.length;
  if (count === 0) return BUILDINGS.hold.blurb;
  const hidden = count === 1 ? '1 settler hides here' : `${count} settlers hide here`;
  return arrowsOf(hold) > 0 ? `${hidden}. The hold shoots arrows.` : `${hidden}.`;
}

function choosesBuilding(session: Session, units: Unit[]): boolean {
  return session.menu === 'build' && units.some((unit) => unit.type === 'settler');
}

function unitButtons(session: Session, units: Unit[]): HudButton[] {
  const player = session.world.players[session.viewer];
  if (choosesBuilding(session, units)) {
    const buttons = BUILD_MENU.map((type) => {
      const def = BUILDINGS[type];
      return { ...priced(session, type, { type: 'pick', building: type }, def.name, def.cost, def.era, buildingInfo(player, type)), purpose: def.purpose };
    });
    buttons.push(button('back', { type: 'menu', menu: 'main' }, 'Back', { tone: 'stop' }));
    return buttons;
  }
  const buttons: HudButton[] = [];
  if (units.some((unit) => unit.type === 'settler')) buttons.push(button('build', { type: 'menu', menu: 'build' }, 'Build', { tone: 'go' }));
  buttons.push(button('stop', { type: 'stop' }, 'Stop'));
  if (units.some((unit) => unit.type !== 'settler')) {
    buttons.push(button('attackMove', { type: 'arm', mode: 'attackMove' }, 'Attack move', { note: 'find and fight', lit: session.armed === 'attackMove', info: { ...ATTACK_MOVE_INFO, cost: [] } }));
  }
  return buttons;
}

function buildingButtons(session: Session, building: Building): HudButton[] {
  const { world, viewer } = session;
  const player = world.players[viewer];
  const def = BUILDINGS[building.type];
  const buttons: HudButton[] = [];
  if (isComplete(building)) {
    for (const unit of def.trains) {
      buttons.push(priced(session, unit, { type: 'train', unit }, UNITS[unit].name, UNITS[unit].cost, UNITS[unit].era, unitInfo(player, unit, building.level)));
    }
    for (const tech of def.techs) {
      const info = TECHS[tech];
      // The second step of an upgrade appears when the first one is done.
      if (player.techs.includes(tech) || (info.requires && !player.techs.includes(info.requires))) continue;
      const priceTag = priced(session, tech, { type: 'research', tech }, info.name, info.cost, info.era, techInfo(player, tech));
      const busy = isQueued(world, viewer, (item) => item.kind === 'tech' && item.tech === tech);
      buttons.push(busy ? inProgress(priceTag) : priceTag);
    }
    const level = nextLevel(building.type, building.level);
    if (level) {
      const about = levelInfo(player, building.type, building.level);
      const priceTag = { ...priced(session, 'upgrade', { type: 'upgrade' }, 'Upgrade', level.cost, level.era, about), purpose: level.purpose };
      buttons.push(building.queue.some((item) => item.kind === 'level') ? inProgress(priceTag) : priceTag);
    }
    if (building.type === 'market') {
      for (const row of [0, 1]) {
        for (const get of RESOURCES) {
          const give = RESOURCES.filter((resource) => resource !== get)[row]!;
          const label = `Get ${tradeReturn(world, give, get)} ${get}`;
          buttons.push(button(`trade-${give}-${get}`, { type: 'trade', give, get }, label, { note: `for ${TRADE.lot} ${give}`, dim: player.resources[give] < TRADE.lot }));
        }
      }
    }
    const next = ERA_ADVANCE[player.era];
    if (building.type === 'hold' && player.era < LAST_ERA && next) {
      const priceTag = priced(session, 'advance', { type: 'advance' }, ERA_NAMES[player.era + 1]!, next.cost, player.era, eraInfo(player));
      buttons.push(isQueued(world, viewer, (item) => item.kind === 'era') ? inProgress(priceTag) : { ...priceTag, tone: 'go' });
    }
    if (building.type === 'hold') {
      const settlers = world.units.filter((unit) => unit.owner === viewer && unit.type === 'settler');
      const coming = settlers.filter((unit) => unit.order.kind === 'shelter').length;
      buttons.push(button('shelter', { type: 'shelter' }, 'Hide settlers', { note: 'in the hold', dim: coming === settlers.length, info: { ...SHELTER_INFO, cost: [] } }));
      if (building.sheltered.length + coming > 0) {
        buttons.push(button('release', { type: 'release' }, 'Back to work', { tone: 'go', info: { ...RELEASE_INFO, cost: [] } }));
      }
    }
    if (def.trains.length > 0) {
      buttons.push(button('rally', { type: 'arm', mode: 'rally' }, 'Rally', { note: 'tap the map', lit: session.armed === 'rally', info: { ...RALLY_INFO, cost: [] } }));
    }
  }
  if (building.type !== 'hold') {
    buttons.push(button('demolish', { type: 'demolish' }, isComplete(building) ? 'Demolish' : 'Cancel', { tone: 'stop' }));
  }
  return buttons;
}

export function clock(ticks: number): string {
  const seconds = Math.floor(ticks / TICK_RATE);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The hint stays until the player has held a button down once, but only where a button has a popup. */
function holdHint(session: Session, buttons: HudButton[]): string {
  return session.teachHold && buttons.some((entry) => entry.info) ? 'Press and hold a button to learn more' : '';
}

export function buildHud(session: Session): HudModel {
  const { world, viewer } = session;
  const player = world.players[viewer];
  let idle = 0;
  let army = 0;
  for (const unit of world.units) {
    if (unit.owner !== viewer) continue;
    if (unit.type !== 'settler') army += 1;
    else if (unit.order.kind === 'idle') idle += 1;
  }

  const hud: HudModel = {
    resources: {
      food: Math.floor(player.resources.food),
      wood: Math.floor(player.resources.wood),
      ore: Math.floor(player.resources.ore),
    },
    pop: player.pop,
    popCap: player.popCap,
    era: ERA_NAMES[player.era] ?? '',
    clock: clock(world.tick),
    idle,
    army,
    pencil: session.pencil,
    title: '',
    detail: '',
    health: -1,
    queue: [],
    buttons: [],
    columns: 0,
    hint: '',
    toasts: session.toasts,
  };
  if (world.winner !== -1) return hud;

  if (session.placing) {
    const def = BUILDINGS[session.placing.type];
    hud.title = def.name;
    hud.detail = def.blurb;
    hud.buttons = [
      button('place', { type: 'place' }, 'Place', { tone: 'go', cost: costParts(session, def.cost) }),
      button('cancelPlace', { type: 'cancelPlace' }, 'Cancel', { tone: 'stop' }),
    ];
    return hud;
  }

  const units = selectedUnitList(session);
  const first = units[0];
  if (first) {
    if (units.length === 1) {
      const def = UNITS[first.type];
      hud.title = def.name;
      hud.detail = first.type === 'settler' || first.order.kind === 'hunt' ? doing(first) : def.blurb;
      hud.health = first.hp / first.maxHp;
    } else {
      const counts = new Map<UnitType, number>();
      let health = 0;
      for (const unit of units) {
        counts.set(unit.type, (counts.get(unit.type) ?? 0) + 1);
        health += unit.hp / unit.maxHp;
      }
      hud.title = counts.size === 1 ? `${units.length} ${PLURALS[first.type]}` : `${units.length} units`;
      hud.detail = counts.size === 1 ? UNITS[first.type].blurb : [...counts].map(([type, count]) => `${count} ${count === 1 ? UNITS[type].name : PLURALS[type]}`).join(', ');
      hud.health = health / units.length;
    }
    // While the hint says it, the detail does not have to.
    if (choosesBuilding(session, units) && !session.teachHold) hud.detail = 'Press and hold a building to learn more.';
    hud.buttons = unitButtons(session, units);
    hud.hint = holdHint(session, hud.buttons);
    return hud;
  }

  const building = selectedBuildingOf(session);
  if (building) {
    const def = BUILDINGS[building.type];
    hud.title = def.name;
    if (!isComplete(building)) {
      hud.detail = `Being built: ${Math.floor(building.progress * 100)}%`;
      hud.health = building.progress;
    } else {
      hud.health = building.hp / maxHp(building);
      if (LEVEL_UPS[building.type]) hud.title = `${def.name}, level ${building.level}`;
      hud.detail = WORKPLACES[building.type] ? fieldDetail(session, building) : building.type === 'hold' ? holdDetail(building) : def.blurb;
      const needed = queueTicksNeeded(world, building);
      hud.queue = building.queue.map((item, at) => ({
        label: queueLabel(session, building, item),
        progress: at === 0 && needed > 0 ? Math.min(1, building.queueTicks / needed) : 0,
      }));
    }
    hud.buttons = buildingButtons(session, building);
    hud.hint = holdHint(session, hud.buttons);
    // One column for each resource to get.
    if (building.type === 'market') hud.columns = RESOURCES.length;
  }
  return hud;
}
