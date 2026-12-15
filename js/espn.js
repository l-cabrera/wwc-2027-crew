// Real results straight from ESPN's public scoreboard (the feed the home panel uses).
// ESPN lets web pages read it, but blocks Google Apps Script, so each phone fetches it here.
// Only play-off and match days that have started are fetched; finished days are cached for good.
// Anything typed into the sheet's Results tab wins over ESPN (see store.js).

import { PLAYOFFS } from './data/teams.js';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const LEAGUES = [
  { slug: 'fifa.wwcq.ply', from: '2027-02-01', to: '2027-02-28' }, // the three play-offs
  { slug: 'fifa.wwc', from: '2027-06-23', to: '2027-07-26' }, // the World Cup (a day either side)
];
const CACHE_KEY = 'wwc-espn-v1';
const FRESH_MS = 3 * 60 * 1000; // re-check a day that isn't over every 3 minutes at most
const DAY_MS = 86400000;

const ymd = (d, timeZone = 'UTC') =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

let cache = {};
try {
  cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {};
} catch {
  cache = {};
}
const saveCache = () => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* full storage: just fetch again next time */
  }
};

/**
 * One ESPN event → { day (in Brazil), city, home, away, hg, ag, pk, final }.
 * Teams are ESPN's 3-letter codes, which are the same as ours ('' while TBD).
 */
export function parseEvent(ev) {
  const c = ev?.competitions?.[0];
  if (!c || c.competitors?.length !== 2) return null;
  const side = (ha) => c.competitors.find((k) => k.homeAway === ha) || {};
  const h = side('home'), a = side('away');
  const code = (k) => {
    const s = String(k.team?.abbreviation || '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) && s !== 'TBD' ? s : '';
  };
  const type = ev.status?.type || {};
  const hg = Number(h.score), ag = Number(a.score);
  const final = (type.completed === true || type.state === 'post') && !isNaN(hg) && !isNaN(ag);
  let pk = '';
  if (final && hg === ag) {
    const hs = Number(h.shootoutScore), as = Number(a.shootoutScore);
    if (h.shootoutScore != null && a.shootoutScore != null && hs !== as) pk = hs > as ? code(h) : code(a);
    else if (h.winner === true || a.winner === true) pk = h.winner === true ? code(h) : code(a);
  }
  return {
    id: String(ev.id || ''),
    day: ymd(new Date(ev.date || c.date), 'America/Sao_Paulo'),
    city: String(c.venue?.address?.city || ''),
    home: code(h),
    away: code(a),
    hg: final ? hg : '',
    ag: final ? ag : '',
    pk,
    final,
  };
}

/** The (league, day) pairs worth asking about: play-off and match days up to today. */
function wantedDays(today = new Date()) {
  const out = [];
  const t = ymd(today);
  for (const L of LEAGUES) {
    for (let d = new Date(L.from + 'T12:00:00Z'); ymd(d) <= L.to && ymd(d) <= t; d = new Date(d.getTime() + DAY_MS)) {
      out.push({ slug: L.slug, day: ymd(d) });
    }
  }
  return out;
}

const keyOf = (w) => `${w.slug}|${w.day}`;
// A day is settled once we fetched it two days after it ended (every game is final by then).
const settled = (w, entry) => entry && entry.at > new Date(w.day + 'T00:00:00Z').getTime() + 3 * DAY_MS;
const fresh = (w, entry) => settled(w, entry) || (entry && Date.now() - entry.at < FRESH_MS);

let running = null;

/** Fetches whatever is due. Resolves to true if anything changed. Never throws. */
export function refreshEspn() {
  if (running) return running;
  const due = wantedDays().filter((w) => !fresh(w, cache[keyOf(w)]));
  if (!due.length) return Promise.resolve(false);
  running = (async () => {
    let changed = false;
    for (let i = 0; i < due.length; i += 6) {
      await Promise.all(
        due.slice(i, i + 6).map(async (w) => {
          try {
            const res = await fetch(`${BASE}${w.slug}/scoreboard?dates=${w.day.replace(/-/g, '')}`);
            if (!res.ok) return;
            const games = ((await res.json()).events || []).map(parseEvent).filter(Boolean);
            const before = JSON.stringify(cache[keyOf(w)]?.games || []);
            cache[keyOf(w)] = { at: Date.now(), games };
            if (JSON.stringify(games) !== before) changed = true;
          } catch {
            /* offline or ESPN down: try again later */
          }
        }),
      );
    }
    saveCache();
    return changed;
  })().finally(() => (running = null));
  return running;
}

const gamesOf = (slug) =>
  Object.entries(cache)
    .filter(([k]) => k.startsWith(slug + '|'))
    .flatMap(([, v]) => v.games || []);

/** Results in the sheet's shape, [{ match, home, away, hg, ag, pk }], matched to our Match # by date + city. */
export function espnResults(matches) {
  const ids = new Map(matches.map((m) => [`${m.date}|${fold(m.city)}`, m.id]));
  const out = new Map();
  for (const g of gamesOf('fifa.wwc')) {
    const match = ids.get(`${g.day}|${fold(g.city)}`);
    if (match) out.set(match, { match, home: g.home, away: g.away, hg: g.hg, ag: g.ag, pk: g.pk });
  }
  return [...out.values()];
}

/** { P1: 'AUT', ... } for the play-offs ESPN has as final. Two legs are added up; a tie goes to the shootout. */
export function espnPlayoffs() {
  const out = {};
  for (const [key, p] of Object.entries(PLAYOFFS)) {
    const games = gamesOf('fifa.wwcq.ply').filter((g) => g.final && p.teams.includes(g.home) && p.teams.includes(g.away))
      .sort((a, b) => a.day.localeCompare(b.day));
    if (!games.length) continue;
    const goals = { [p.teams[0]]: 0, [p.teams[1]]: 0 };
    for (const g of games) (goals[g.home] += g.hg), (goals[g.away] += g.ag);
    const [x, y] = p.teams;
    const w = goals[x] > goals[y] ? x : goals[y] > goals[x] ? y : games[games.length - 1].pk;
    if (p.teams.includes(w)) out[key] = w;
  }
  return out;
}

/** Sheet rows win: a typed score beats ESPN's, and typed teams beat ESPN's teams. */
export function mergeResults(sheet = [], espn = []) {
  const byId = new Map(espn.map((r) => [r.match, { ...r }]));
  for (const s of sheet) {
    const e = byId.get(s.match) || { match: s.match, home: '', away: '', hg: '', ag: '', pk: '' };
    const typed = s.hg !== '' && s.hg != null && s.ag !== '' && s.ag != null;
    byId.set(s.match, {
      match: s.match,
      home: s.home || e.home,
      away: s.away || e.away,
      hg: typed ? s.hg : e.hg,
      ag: typed ? s.ag : e.ag,
      pk: typed ? s.pk : e.pk,
    });
  }
  return [...byId.values()].sort((a, b) => a.match - b.match);
}
