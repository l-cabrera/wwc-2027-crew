// Bracket challenge logic: no DOM, no store. Used by the Extras views, the
// write rules (mutations.js) and the demo backend.
//
// Two games (decided with the crew):
//   • "bracket"  — every group match (win / draw / loss) + the whole knockout tree.
//                  Locks at the opening kickoff.
//   • "knockout" — a second chance: the real Round of 16, picked again.
//                  Opens once the Round of 16 is set, locks at its first kickoff.
// Knockout picks are { w: winner code, pk: true if it's a draw that goes to penalties }.

import { CONFIG } from './config.js';
import { DRAW, PLAYOFFS } from './data/teams.js';

/** A play-off path ('P1') counts as its winner once that's decided, so picks match real results. */
export const canon = (code) => PLAYOFFS[code]?.winner || code || '';

export const GROUPS = 'ABCDEFGH'.split('');

/** Who plays whom from the Round of 16 on ("1A" = winner of group A, "W49" = winner of match 49). */
export const KO = {
  49: ['1A', '2B'], 50: ['1C', '2D'], 51: ['1B', '2A'], 52: ['1D', '2C'],
  53: ['1E', '2F'], 54: ['1G', '2H'], 55: ['1F', '2E'], 56: ['1H', '2G'],
  57: ['W49', 'W50'], 58: ['W53', 'W54'], 59: ['W51', 'W52'], 60: ['W55', 'W56'],
  61: ['W57', 'W58'], 62: ['W59', 'W60'],
  63: ['L61', 'L62'],
  64: ['W61', 'W62'],
};
export const R16 = [49, 50, 51, 52, 53, 54, 55, 56];
export const ROUNDS = [
  { key: 'r16', label: 'Round of 16', ids: R16, pts: 2 },
  { key: 'qf', label: 'Quarter-finals', ids: [57, 58, 59, 60], pts: 3 },
  { key: 'sf', label: 'Semi-finals', ids: [61, 62], pts: 5 },
  { key: '3rd', label: 'Third place', ids: [63], pts: 3 },
  { key: 'final', label: 'Final', ids: [64], pts: 8 },
];
export const KO_IDS = ROUNDS.flatMap((r) => r.ids);
const roundOf = (id) => ROUNDS.find((r) => r.ids.includes(Number(id)));
export const FINAL = 64;

// Scoring, shown on the leaderboard page too.
export const SCORING = { group: 1, pkBonus: 1 };

// Brazil host cities are all on UTC-3.
export const kickoff = (m) => new Date(`${m.date}T${m.time || '00:00'}:00-03:00`);

/** "Now". In demo mode, ?now=2027-07-12 pretends it's that day (to try locks and scoring). */
export function now() {
  const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const demo = !CONFIG.API_URL || params.has('demo');
  const q = demo ? params.get('now') : '';
  return q && /^\d{4}-\d{2}-\d{2}(T[\d:]+)?$/.test(q) ? new Date(q.length === 10 ? `${q}T12:00:00-03:00` : `${q}-03:00`) : new Date();
}

/** When each game locks (a Date), from the match schedule. */
export function lockTime(kind, matches) {
  if (kind === 'xi') return null;
  const ids = kind === 'bracket' ? [1] : R16;
  const times = matches.filter((m) => ids.includes(m.id)).map(kickoff).filter((d) => !isNaN(d));
  return times.length ? new Date(Math.min(...times)) : null;
}
export const isLocked = (kind, matches, at = now()) => {
  const t = lockTime(kind, matches);
  return !!t && at >= t;
};

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

export const groupTeams = (g) => [1, 2, 3, 4].map((i) => DRAW[`${g}${i}`]).filter(Boolean);

/** The six matches of a group: [{ id, home, away, date, time, city }]. */
export function groupMatches(matches, g) {
  return matches
    .filter((m) => m.stage === `Group ${g}`)
    .map((m) => {
      const [home, away] = String(m.matchup).split(/\s+vs?\.?\s+/i).map((s) => s.trim());
      return { ...m, home, away };
    })
    .sort((a, b) => a.id - b.id);
}

/**
 * Table for a group. `outcome(match)` → 'H' | 'D' | 'A' | '' (not picked / not played).
 * `order` (optional) is a full ranking used to break ties on points; `goals(match)` → [h, a] for real results.
 * Returns { rows: [{ code, pts, w, d, l, gd, gf, played }], ties: [[codes level on points]] }.
 */
export function standings(g, gms, outcome, { order = [], goals = null } = {}) {
  const teams = groupTeams(g);
  const row = Object.fromEntries(teams.map((c) => [c, { code: c, pts: 0, w: 0, d: 0, l: 0, gd: 0, gf: 0, played: 0 }]));
  for (const m of gms) {
    const o = outcome(m);
    const h = row[m.home], a = row[m.away];
    if (!o || !h || !a) continue;
    h.played++, a.played++;
    if (o === 'H') (h.pts += 3), h.w++, a.l++;
    else if (o === 'A') (a.pts += 3), a.w++, h.l++;
    else (h.pts += 1), (a.pts += 1), h.d++, a.d++;
    if (goals) {
      const [hg, ag] = goals(m);
      h.gf += hg, a.gf += ag, (h.gd += hg - ag), (a.gd += ag - hg);
    }
  }
  const rank = (c) => (order.includes(c) ? order.indexOf(c) : 10 + teams.indexOf(c));
  const rows = Object.values(row).sort((x, y) => y.pts - x.pts || (goals ? y.gd - x.gd || y.gf - x.gf : 0) || rank(x.code) - rank(y.code));
  const ties = [];
  if (!goals) {
    for (const r of rows) {
      const level = rows.filter((x) => x.pts === r.pts).map((x) => x.code);
      if (level.length > 1 && !ties.some((t) => t[0] === level[0])) ties.push(level);
    }
  }
  return { rows, ties };
}

// ---------------------------------------------------------------------------
// Knockouts
// ---------------------------------------------------------------------------

/**
 * Fill in the knockout tree. `qualifier('1A')` → team code ('' if unknown).
 * `pickOf(id, home, away)` → { w, pk } | null. Returns { [id]: { id, home, away, pick } }, where a pick
 * whose winner isn't one of the two teams (because an earlier pick changed) is dropped.
 */
export function resolveKO(qualifier, pickOf) {
  const out = {};
  const side = (slot) => {
    const kind = slot[0];
    if (kind === 'W' || kind === 'L') {
      const m = out[Number(slot.slice(1))];
      if (!m?.pick?.w) return '';
      return kind === 'W' ? m.pick.w : m.pick.w === m.home ? m.away : m.home;
    }
    return qualifier(slot);
  };
  for (const id of KO_IDS) {
    const [a, b] = KO[id];
    const home = side(a), away = side(b);
    let pick = pickOf(id, home, away);
    if (pick && pick.w && pick.w !== home && pick.w !== away) pick = null;
    out[id] = { id, home, away, pick: pick || null };
  }
  return out;
}

/** Qualifiers from a set of group tables: { A: rows, ... } → '1A' → code. */
export const qualifierFrom = (tables) => (slot) => {
  const pos = Number(slot[0]), g = slot[1];
  const rows = tables[g];
  return rows && rows[pos - 1] ? rows[pos - 1].code : '';
};

/** Everything about a full bracket's picks: group tables, ties to sort, the knockout tree, progress. */
export function evalBracket(matches, data = {}) {
  const tables = {}, ties = {};
  let groupPicked = 0, groupTotal = 0;
  for (const g of GROUPS) {
    const gms = groupMatches(matches, g);
    groupTotal += gms.length;
    groupPicked += gms.filter((m) => data.g?.[m.id]).length;
    const s = standings(g, gms, (m) => data.g?.[m.id] || '', { order: data.order?.[g] || [] });
    tables[g] = s.rows;
    // A tie only needs sorting once every match in the group is picked.
    if (gms.every((m) => data.g?.[m.id])) ties[g] = s.ties;
  }
  const groupsDone = groupPicked === groupTotal && groupTotal > 0;
  const ko = resolveKO(groupsDone ? qualifierFrom(tables) : () => '', (id) => data.ko?.[id]);
  const koPicked = KO_IDS.filter((id) => ko[id].pick?.w).length;
  return { tables, ties, ko, groupPicked, groupTotal, koPicked, koTotal: KO_IDS.length, groupsDone };
}

/** The second-chance bracket, from the real Round of 16 teams. */
export function evalKnockout(results, data = {}) {
  const r16 = Object.fromEntries(R16.map((id) => [id, results.find((r) => r.match === id)]));
  const ready = R16.every((id) => r16[id]?.home && r16[id]?.away);
  const slotTeam = {};
  if (ready) {
    R16.forEach((id) => {
      const [a, b] = KO[id];
      slotTeam[a] = r16[id].home;
      slotTeam[b] = r16[id].away;
    });
  }
  const ko = resolveKO((slot) => slotTeam[slot] || '', (id) => data.ko?.[id]);
  return { ready, ko, koPicked: KO_IDS.filter((id) => ko[id].pick?.w).length, koTotal: KO_IDS.length };
}

/** Drop picks that no longer fit (e.g. a group pick changed who's in a knockout match). */
export function cleanBracket(matches, data) {
  const e = evalBracket(matches, data);
  const ko = {};
  for (const id of KO_IDS) if (e.ko[id].pick) ko[id] = e.ko[id].pick;
  return { ...data, ko };
}
export function cleanKnockout(results, data) {
  const e = evalKnockout(results, data);
  const ko = {};
  for (const id of KO_IDS) if (e.ko[id].pick) ko[id] = e.ko[id].pick;
  return { ...data, ko };
}

/** How many picks a saved entry has, for "who's filled one in" before brackets are revealed. */
export function progressOf(kind, data, matches, results) {
  if (kind === 'bracket') {
    const e = evalBracket(matches, data);
    return e.groupPicked + e.koPicked;
  }
  if (kind === 'knockout') return evalKnockout(results, data).koPicked;
  return (data.p || []).filter(Boolean).length;
}
export const totalPicks = (kind, matches) => (kind === 'bracket' ? matches.filter((m) => /^Group /.test(m.stage)).length + KO_IDS.length : kind === 'knockout' ? KO_IDS.length : 11);

// ---------------------------------------------------------------------------
// Results and scoring
// ---------------------------------------------------------------------------

/**
 * A real result → what happened, from the point of view of the schedule's home side.
 * `r` = { match, home, away, hg, ag, pk } (pk = penalty shoot-out winner's code).
 */
export function actual(r, fixtureHome) {
  if (!r || r.hg === '' || r.ag === '' || r.hg == null || r.ag == null) return null;
  const flip = !!fixtureHome && canon(r.away) === canon(fixtureHome);
  const hg = flip ? r.ag : r.hg, ag = flip ? r.hg : r.ag;
  const outcome = hg > ag ? 'H' : hg < ag ? 'A' : 'D';
  const winner = r.hg > r.ag ? r.home : r.hg < r.ag ? r.away : r.pk || '';
  return { outcome, winner, pens: r.hg === r.ag, goals: Number(r.hg) + Number(r.ag) };
}

/** Points for one entry. Returns { total, group, ko, exact: count of correct picks, tbDiff }. */
export function score(kind, data, matches, results) {
  const res = new Map(results.map((r) => [r.match, r]));
  let group = 0, ko = 0, correct = 0;
  if (kind === 'bracket') {
    for (const g of GROUPS)
      for (const m of groupMatches(matches, g)) {
        const a = actual(res.get(m.id), m.home);
        if (a && data.g?.[m.id] === a.outcome) (group += SCORING.group), correct++;
      }
  }
  for (const id of KO_IDS) {
    const p = data.ko?.[id];
    const a = actual(res.get(id));
    if (!p?.w || !a?.winner) continue;
    if (canon(p.w) === canon(a.winner)) {
      ko += roundOf(id).pts + (!!p.pk === a.pens ? SCORING.pkBonus : 0);
      correct++;
    }
  }
  const fin = actual(res.get(FINAL));
  const tbDiff = fin && data.tb !== '' && data.tb != null ? Math.abs(Number(data.tb) - fin.goals) : null;
  return { total: group + ko, group, ko, correct, tbDiff };
}
