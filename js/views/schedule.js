// The schedule grid: host cities down the side, every tournament day across
// the top, one group-colored tile per match, with the crew going on each.
// Laid out like the official match schedule poster.

import { store, sel } from '../store.js';
import { esc, same, slug, parseDate, cityMeta, cityStyle, isAttending, fmtTime, TOURNAMENT, COLORS, memberColor, initials, isDarkColor } from '../util.js';
import { matchup, playsIn } from './matches.js';
import { resolveSide, sideShort, sideHtml, sideText } from '../teams.js';

export const GROUP_COLORS = {
  A: '#fde58a',
  B: '#d3e79f',
  C: '#86c08f',
  D: '#a3d5f2',
  E: '#f59b80',
  F: '#f7aecb',
  G: '#95a8dc',
  H: '#bda8da',
};

const PHASES = [
  ['Group Stage', (s) => s.startsWith('Group')],
  ['Round of 16', (s) => s === 'Round of 16'],
  ['Quarter-finals', (s) => s === 'Quarter-Final'],
  ['Semi-finals', (s) => s === 'Semi-Final'],
  ['Final & Bronze Final', (s) => s === 'Final' || s === 'Bronze Final'],
];
const phaseOf = (stage) => (PHASES.find(([, f]) => f(stage)) || ['Other'])[0];

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function allDays(matches) {
  const first = [TOURNAMENT.start, ...matches.map((m) => m.date)].sort()[0];
  const last = [TOURNAMENT.end, ...matches.map((m) => m.date)].sort().at(-1);
  const out = [];
  for (let d = parseDate(first); d <= parseDate(last); d.setDate(d.getDate() + 1)) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

function tileStyle(m) {
  const g = m.stage.match(/^Group ([A-H])$/);
  if (g) return `--tile:${GROUP_COLORS[g[1]]};--tile-fg:var(--ink)`;
  if (m.stage === 'Final') return `--tile:linear-gradient(135deg,#f8e08e,#c99a2e 60%,#f3d47a);--tile-fg:var(--ink)`;
  return `--tile:#26262e;--tile-fg:#fff`;
}

function tileLabel(m) {
  if (m.stage === 'Final') return '<b class="tile__big">Final</b>';
  if (m.stage === 'Bronze Final') return '<b class="tile__big">Bronze<br>Final</b>';
  const g = m.stage.match(/^Group ([A-H])$/);
  const t = matchup(m.matchup);
  if (g) {
    // After the draw: the two teams with flags. Before: "Group B".
    if (resolveSide(t.a) || resolveSide(t.b)) return `<span class="tile__teams">${sideShort(t.a)}<i>v</i>${sideShort(t.b)}</span>`;
    return `<span class="tile__grp">Group</span><b class="tile__big">${g[1]}</b>`;
  }
  return `<b class="tile__ko">${esc(t.a)}<i>v</i>${esc(t.b)}</b>`;
}

// Going = solid dot in the person's color. Interested / need a ticket = hollow, dashed.
function dot(r) {
  const c = memberColor(sel.member(r.member));
  const going = isAttending(r.status);
  return `<span class="dot ${going ? (isDarkColor(c) ? 'dot--dark' : '') : 'dot--maybe'}" style="--av:${COLORS[c]}" title="${esc(r.member)}: ${going ? 'going' : esc(r.status.toLowerCase())}">${esc(initials(r.member))}</span>`;
}

function tile(m, scope, team) {
  const rs = sel.rsvpsFor(m.id).filter((r) => r.status !== 'Skipping');
  const going = rs.filter((r) => isAttending(r.status));
  const maybe = rs.filter((r) => !isAttending(r.status));
  const mine = rs.find((r) => same(r.member, store.me));
  // Crew / Mine filters: going = full color, only interested = half faded, nobody = faded.
  const level =
    scope === 'crew' ? (going.length ? 'full' : rs.length ? 'half' : 'dim')
    : scope === 'mine' ? (!mine ? 'dim' : isAttending(mine.status) ? 'full' : 'half')
    : 'full';
  const off = team && !playsIn(m, team);
  const people = [...going, ...maybe];
  const shown = people.slice(0, 3).map(dot).join('');
  const more = people.length > 3 ? `<span class="dot dot--more">+${people.length - 3}</span>` : '';
  const t = matchup(m.matchup);
  const teams = [t.a, t.b].filter(Boolean).map(sideText).join(' v ');
  const title = `#${m.id} ${teams} — ${m.city}${m.time ? `, ${fmtTime(m.time)}` : ''}${going.length ? ` · ${going.length} going` : ''}${maybe.length ? ` · ${maybe.length} maybe` : ''}`;
  return `<button class="tile ${mine ? 'tile--mine' : ''} ${off ? 'tile--dim' : level !== 'full' ? 'tile--' + level : ''}" data-act="openMatch" data-id="${m.id}" style="${tileStyle(m)}" title="${esc(title)}">
    <span class="tile__no">${m.id}</span>
    ${tileLabel(m)}
    ${people.length ? `<span class="tile__crew">${shown}${more}</span>` : ''}
    ${going.length ? `<span class="tile__count" title="${going.length} going">${going.length}</span>` : ''}
    ${mine ? (isAttending(mine.status) ? `<span class="tile__me" title="You're going">✓</span>` : `<span class="tile__me tile__me--maybe" title="You: ${esc(mine.status)}">?</span>`) : ''}
  </button>`;
}

// Frozen date header (the match grid and the crew timeline). The grid scrolls sideways in its own box, which stops a
// plain `position: sticky` header from sticking to the page as you scroll down.
// So a copy of the table, clipped to its header rows, sits in a sticky strip
// laid over the real header and follows
// the grid's sideways scroll. Swiping the copy scrolls the grid too.
export function mountFrozenHeader(root) {
  const grid = root.querySelector('.sched-scroll');
  const clip = root.querySelector('.sched-frozen__clip');
  if (!grid || !clip) return;
  const table = grid.querySelector('table');
  const copy = table.cloneNode(true);
  copy.querySelectorAll('[data-act], a, [tabindex]').forEach((el) => {
    el.removeAttribute('data-act');
    el.setAttribute('tabindex', '-1');
  });
  clip.replaceChildren(copy);
  const fit = () => {
    const head = table.tHead;
    const h = `${head.offsetTop + head.offsetHeight + 3}px`;
    clip.style.height = h;
    clip.parentElement.style.height = h; // sticks only while the grid is on screen…
    clip.parentElement.style.marginBottom = `-${h}`; // …and sits right on top of the real header
    clip.scrollLeft = grid.scrollLeft;
  };
  fit();
  let syncing = null;
  const follow = (from, to) => () => {
    if (syncing && syncing !== from) return;
    syncing = from;
    to.scrollLeft = from.scrollLeft;
    requestAnimationFrame(() => { syncing = null; });
  };
  grid.addEventListener('scroll', follow(grid, clip), { passive: true });
  clip.addEventListener('scroll', follow(clip, grid), { passive: true });
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(fit);
}

export function renderGrid(scope, team = '') {
  const { matches } = store.data;
  const cities = [...store.data.cities].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  const days = allDays(matches);
  const byKey = new Map(matches.map((m) => [`${m.city}|${m.date}`, m]));
  const matchDays = new Set(matches.map((m) => m.date));
  const stadium = (city) => matches.find((m) => m.city === city)?.stadium || '';

  // Phase band: merge consecutive days of the same phase; rest days get a blank band cell.
  const band = [];
  days.forEach((d) => {
    const phase = matchDays.has(d) ? phaseOf(matches.find((m) => m.date === d).stage) : '';
    const last = band.at(-1);
    if (last && last.phase === phase) last.span++;
    else band.push({ phase, span: 1 });
  });

  // Rest days run together into one tall "REST DAY(S)" cell per stretch.
  const restRuns = new Map();
  days.forEach((d, i) => {
    if (matchDays.has(d)) return;
    const start = i > 0 && !matchDays.has(days[i - 1]) ? restRuns.get(days[i - 1]).start : d;
    restRuns.set(d, { start, len: 0 });
    restRuns.get(start).len++;
  });

  const today = new Date().toISOString().slice(0, 10);
  const head = days
    .map((d) => {
      const dt = parseDate(d);
      return `<th class="sched-day ${matchDays.has(d) ? '' : 'sched-day--rest'} ${d === today ? 'sched-day--today' : ''}" scope="col">
        <span>${WD[dt.getDay()]}</span><b>${dt.getDate()}</b><span>${MO[dt.getMonth()]}</span></th>`;
    })
    .join('');

  const rows = cities
    .map((c, ci) => {
      const cells = days
        .map((d) => {
          if (!matchDays.has(d)) {
            const run = restRuns.get(d);
            if (ci > 0 || run.start !== d) return '';
            const len = restRuns.get(d).len;
            return `<td class="sched-rest" rowspan="${cities.length}" colspan="${len}"><span>Rest day${len > 1 ? 's' : ''}</span></td>`;
          }
          const m = byKey.get(`${c.name}|${d}`);
          return `<td class="sched-cell">${m ? tile(m, scope, team) : ''}</td>`;
        })
        .join('');
      return `<tr><th class="sched-city" scope="row" style="${cityStyle(c.name)}"><a href="#/city/${slug(c.name)}">
        <b>${esc(c.name)}</b><small>${esc(stadium(c.name))}</small></a></th>${cells}</tr>`;
    })
    .join('');

  // Group legend with the teams pulled from the group-stage matchups.
  const legend = 'ABCDEFGH'
    .split('')
    .map((g) => {
      const teams = new Set();
      matches
        .filter((m) => m.stage === `Group ${g}`)
        .forEach((m) => {
          const t = matchup(m.matchup);
          [t.a, t.b].filter(Boolean).forEach((x) => teams.add(x.trim()));
        });
      const sorted = [...teams].sort((a, b) => (/^[A-H]\d$/.test(a) ? 1 : 0) - (/^[A-H]\d$/.test(b) ? 1 : 0) || a.localeCompare(b));
      return `<div class="legend-group" style="--tile:${GROUP_COLORS[g]}"><h4>Group ${g}</h4><ul>${sorted.map((t) => `<li>${sideHtml(t)}</li>`).join('')}</ul></div>`;
    })
    .join('');

  return `<div class="sched-wrap">
    <div class="sched-frozen" aria-hidden="true"><div class="sched-frozen__clip"></div></div>
    <div class="sched-scroll" tabindex="0" aria-label="Match schedule grid. Scroll sideways for more days.">
      <table class="sched">
        <thead>
          <tr class="sched-band"><th class="sched-corner" rowspan="2"><span>Tap a match to RSVP</span></th>
            ${band.map((b) => `<th colspan="${b.span}" class="${b.phase ? '' : 'sched-band--rest'}"><span>${esc(b.phase)}</span></th>`).join('')}</tr>
          <tr>${head}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    </div>
    <p class="sched-key">
      <span><span class="dot" style="--av:${COLORS.cyan}">AB</span> going</span>
      <span><span class="dot dot--maybe" style="--av:${COLORS.cyan}">AB</span> interested / needs a ticket</span>
      <span><span class="tile__count tile__count--key">3</span> how many going</span>
      <span><span class="tile__me tile__me--key">✓</span><span class="tile__me tile__me--maybe tile__me--key">?</span> you: going / maybe</span>
      <span><span class="sched-key__ko"></span> knockout (W = winner)</span>
    </p>
    <div class="legend">${legend}</div>`;
}
