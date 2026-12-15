// Demo mode only: made-up results and sample entries, so the bracket challenge,
// leaderboard and Dream XI can be tried before (or "during", with ?now=…) the tournament.

import { GROUPS, KO_IDS, groupMatches, standings, qualifierFrom, resolveKO, kickoff, evalBracket, evalKnockout } from './bracket.js';
import { allPlayers, slotsOf, FORMATIONS, fitsSlot } from './xi.js';
import { PLAYOFFS } from './data/teams.js';

function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const goals = (r) => [0, 0, 1, 1, 1, 2, 2, 3, 4][Math.floor(r() * 9)];

/** Made-up play-off winners once the play-offs are over (end of Feb 2027), like the sheet's sync would send. */
export function demoPlayoffs(at) {
  if (at < new Date('2027-03-01T00:00:00-03:00')) return {};
  const r = rng('playoffs-2027');
  return Object.fromEntries(Object.entries(PLAYOFFS).map(([key, p]) => [key, p.teams[r() < 0.5 ? 0 : 1]]));
}

/** Results for every match that has kicked off by `at`, plus the teams of knockout matches already decided. */
export function demoResults(matches, at) {
  const r = rng('results-2027');
  const out = [];
  const played = (id) => {
    const m = matches.find((x) => x.id === id);
    return m && kickoff(m) <= at;
  };
  const tables = {};
  let groupsOver = true;
  for (const g of GROUPS) {
    const gms = groupMatches(matches, g);
    const score = {};
    for (const m of gms) {
      const hg = goals(r), ag = goals(r);
      if (!played(m.id)) {
        groupsOver = false;
        continue;
      }
      score[m.id] = [hg, ag];
      out.push({ match: m.id, home: m.home, away: m.away, hg, ag, pk: '' });
    }
    const s = standings(g, gms, (m) => (score[m.id] ? (score[m.id][0] > score[m.id][1] ? 'H' : score[m.id][0] < score[m.id][1] ? 'A' : 'D') : ''), { goals: (m) => score[m.id] || [0, 0] });
    tables[g] = s.rows;
  }
  if (!groupsOver) return out;
  resolveKO(qualifierFrom(tables), (id, home, away) => {
    if (!home || !away) return null;
    if (!played(id)) {
      out.push({ match: id, home, away, hg: '', ag: '', pk: '' });
      return null;
    }
    const hg = goals(r), ag = goals(r);
    const pk = hg === ag ? (r() < 0.5 ? home : away) : '';
    out.push({ match: id, home, away, hg, ag, pk });
    return { w: hg > ag ? home : hg < ag ? away : pk, pk: hg === ag };
  });
  return out;
}

const pickKO = (r) => (id, home, away) => {
  if (!home || !away) return null;
  const x = r();
  return x < 0.12 ? { w: r() < 0.5 ? home : away, pk: true } : { w: x < 0.6 ? home : away, pk: false };
};

/** A plausible bracket for a sample person. */
export function demoBracket(name, matches) {
  const r = rng('bracket-' + name);
  const g = {};
  for (const grp of GROUPS) for (const m of groupMatches(matches, grp)) g[m.id] = r() < 0.45 ? 'H' : r() < 0.6 ? 'A' : 'D';
  const data = { g, order: {}, ko: {}, tb: 1 + Math.floor(r() * 5) };
  // Pick round by round, so later matches see who won the earlier ones.
  for (const id of KO_IDS) {
    const m = evalBracket(matches, data).ko[id];
    const p = pickKO(r)(id, m.home, m.away);
    if (p) data.ko[id] = p;
  }
  return data;
}

/** A knockout bracket for a sample person, once the Round of 16 is known. */
export function demoKnockout(name, results) {
  if (!evalKnockout(results, {}).ready) return null;
  const r = rng('ko-' + name);
  const data = { ko: {}, tb: 1 + Math.floor(r() * 5) };
  for (const id of KO_IDS) {
    const m = evalKnockout(results, data).ko[id];
    const p = pickKO(r)(id, m.home, m.away);
    if (p) data.ko[id] = p;
  }
  return data;
}

/** A Dream XI for a sample person. */
export function demoXI(name) {
  const r = rng('xi-' + name);
  const fs = Object.keys(FORMATIONS);
  const f = fs[Math.floor(r() * fs.length)];
  const { pos } = slotsOf(f);
  const players = allPlayers();
  const taken = new Set();
  const p = pos.map((sp) => {
    const pool = players.filter((pl) => !taken.has(pl.id) && fitsSlot(pl, sp) && (sp === 'GK' || pl.pos === sp || r() < 0.15));
    const pl = pool[Math.floor(r() * pool.length)];
    if (!pl) return '';
    taken.add(pl.id);
    return pl.id;
  });
  return { f, p, c: p[1 + Math.floor(r() * 10)] || '' };
}
