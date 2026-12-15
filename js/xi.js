// Dream XI: formations, players and seating rules. No DOM, no store.
//
// An XI is { f: '4-3-3', p: [11 player ids, slot 0 = goalkeeper], c: captain id }.
// Rules (decided with the crew): any country; the goalkeeper slot takes goalkeepers only,
// everyone else can play anywhere (their real position is shown).

import { CONFIG } from './config.js';
import { SQUADS } from './data/squads.js';
import { SAMPLE_SQUADS } from './data/sample-squads.js';

// Lines from the back, after the goalkeeper.
export const FORMATIONS = {
  '4-3-3': [['DF', 4], ['MF', 3], ['FW', 3]],
  '4-4-2': [['DF', 4], ['MF', 4], ['FW', 2]],
  '3-4-3': [['DF', 3], ['MF', 4], ['FW', 3]],
  '4-2-3-1': [['DF', 4], ['MF', 2], ['MF', 3], ['FW', 1]],
  '3-5-2': [['DF', 3], ['MF', 5], ['FW', 2]],
  '5-3-2': [['DF', 5], ['MF', 3], ['FW', 2]],
};
export const DEFAULT_FORMATION = '4-3-3';
export const POS_LABEL = { GK: 'Goalkeeper', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' };

/** Slot positions for a formation: ['GK', 'DF', 'DF', ...] (11), and its lines as slot indexes. */
export function slotsOf(f) {
  const lines = FORMATIONS[f] || FORMATIONS[DEFAULT_FORMATION];
  const pos = ['GK'], rows = [[0]];
  for (const [p, n] of lines) {
    rows.push(Array.from({ length: n }, (_, i) => pos.length + i));
    pos.push(...Array(n).fill(p));
  }
  return { pos, rows };
}

const isDemo = () => !CONFIG.API_URL || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo'));
const squads = () => (Object.keys(SQUADS).length ? SQUADS : isDemo() ? SAMPLE_SQUADS : {});
export const squadsAreSample = () => !Object.keys(SQUADS).length && isDemo();

/** Every player: [{ id, team, pos, name }]. Empty until the squads are announced (except in demo mode). */
export function allPlayers() {
  return Object.entries(squads()).flatMap(([team, rows]) => rows.map(([pos, name]) => ({ id: `${team}:${name}`, team, pos, name })));
}
let cache = null;
export const playerById = (id) => {
  if (!cache) cache = new Map(allPlayers().map((p) => [p.id, p]));
  return cache.get(id) || (id ? { id, team: String(id).split(':')[0], pos: '', name: String(id).split(':').slice(1).join(':') } : null);
};

export const emptyXI = () => ({ f: DEFAULT_FORMATION, p: Array(11).fill(''), c: '' });

/** Can this player go in this slot? Goalkeepers only in goal, and only goalkeepers there. */
export const fitsSlot = (player, slotPos) => (slotPos === 'GK') === (player.pos === 'GK');

/** Change formation, keeping everyone: players go to slots of their own position first. */
export function reseat(xi, f) {
  const { pos } = slotsOf(f);
  const people = xi.p.slice(1).filter(Boolean);
  const p = Array(11).fill('');
  p[0] = xi.p[0] || '';
  const rest = [];
  for (const id of people) {
    const want = playerById(id)?.pos;
    const i = pos.findIndex((sp, k) => k > 0 && !p[k] && sp === want);
    if (i > 0) p[i] = id;
    else rest.push(id);
  }
  for (const id of rest) {
    const i = p.findIndex((x, k) => k > 0 && !x);
    if (i > 0) p[i] = id;
  }
  return { ...xi, f, p };
}
