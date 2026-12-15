// Turning the sheet's Matchup text into teams with flags.
//   "Brazil vs A2"  → Brazil (flag) vs whoever DRAW puts in A2 (or "A2")
//   "1A v 2B"       → stays as is until the knockouts are known

import { TEAMS, PLAYOFFS, DRAW } from './data/teams.js';
import { esc } from './util.js';

const FLAG_URL = (iso) => `https://flagcdn.com/${iso}.svg`;

const byKey = new Map();
TEAMS.forEach((t) => [t.code, t.name, ...t.aka].forEach((k) => byKey.set(k.toLowerCase(), t)));
export const teamByCode = (code) => byKey.get(String(code || '').toLowerCase()) || null;

/**
 * One side of a matchup → { team } | { path } | null (unknown text, shown as is).
 * `path` is an undecided play-off: { label, teams: [team, team] }.
 */
export function resolveSide(text) {
  const s = String(text || '').trim();
  const slot = DRAW[s.toUpperCase()];
  const key = slot || s;
  const path = PLAYOFFS[key.toUpperCase()] || Object.values(PLAYOFFS).find((p) => same(p.label, key) || same(p.label + ' winner', key));
  if (path) return path.winner ? { team: teamByCode(path.winner) } : { path: { label: path.label, teams: path.teams.map(teamByCode) } };
  const team = teamByCode(key);
  return team ? { team } : null;
}
/**
 * Play-off winners from the sheet (the sync fills them from ESPN): { P1: 'AUT', ... }.
 * Only a team that is in that path counts; anything else leaves the path as it is.
 */
export function applyPlayoffs(winners = {}) {
  for (const [key, path] of Object.entries(PLAYOFFS)) {
    const w = String(winners?.[key] || '').toUpperCase();
    if (path.teams.includes(w)) path.winner = w;
  }
}

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export const flag = (team, cls = '') =>
  team ? `<img class="flag ${cls}" src="${FLAG_URL(team.iso)}" alt="" loading="lazy" width="20" height="14" title="${esc(team.name)}">` : '';

/** Full name with flag, for lists and match pages. */
export function sideHtml(text) {
  const r = resolveSide(text);
  if (r?.team) return `<span class="team">${flag(r.team)}${esc(r.team.name)}</span>`;
  if (r?.path) return `<span class="team team--path" title="${esc(r.path.label)} play-off winner">${r.path.teams.map((t) => flag(t)).join('')}${r.path.teams.map((t) => esc(t.code)).join('/')}</span>`;
  return esc(text);
}

/** Plain text, e.g. for tooltips. */
export function sideText(text) {
  const r = resolveSide(text);
  return r?.team ? r.team.name : r?.path ? r.path.teams.map((t) => t.name).join('/') : String(text || '');
}

/** Short version for the grid tiles: flag + 3-letter code. */
export function sideShort(text) {
  const r = resolveSide(text);
  if (r?.team) return `<span class="tteam">${flag(r.team)}<b>${esc(r.team.code)}</b></span>`;
  if (r?.path) return `<span class="tteam tteam--path">${r.path.teams.map((t) => flag(t)).join('')}</span>`;
  return `<span class="tteam"><b>${esc(text)}</b></span>`;
}

/** Codes of the known teams in a matchup's sides (play-off paths count both teams). */
export function teamCodes(...sides) {
  return sides.flatMap((s) => {
    const r = resolveSide(s);
    return r?.team ? [r.team.code] : r?.path ? r.path.teams.map((t) => t.code) : [];
  });
}

/** True once the draw has filled in more than the host. */
export const drawIsIn = () => Object.keys(DRAW).length > 1;
