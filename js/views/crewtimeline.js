// Crew timeline: every day of the trip across the top, and
//   1. "Where the crew is": per host city, how many people are there each day
//      (booked + planned stays, plus match days for people with no stay logged);
//   2. one row per person: their stays as city-colored bars (dashed = just
//      planning) and their matches as dots (solid = going, hollow = maybe).
// The header stays frozen like the match grid (see mountFrozenHeader).

import { store, sel } from '../store.js';
import { esc, same, slug, parseDate, fmtDay, fmtRange, daysBetween, inRange, isAttending, isPlanning, cityMeta, cityStyle, TOURNAMENT } from '../util.js';
import { avatar, emptyState } from '../ui.js';

const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MO = ['Jan', 'Feb', 'March', 'April', 'May', 'June', 'July', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayList(from, to) {
  const out = [];
  for (let d = parseDate(from); d <= parseDate(to); d.setDate(d.getDate() + 1)) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

const stays = () => store.data.trips.filter((t) => t.arrival && t.departure && t.departure >= t.arrival);

/** People with anything to show, you first, then by when they arrive. */
function people() {
  const firstDay = (name) =>
    [...sel.tripsOf(name).map((t) => t.arrival), ...store.data.rsvps.filter((r) => same(r.member, name) && r.status !== 'Skipping').map((r) => sel.match(r.match)?.date)]
      .filter(Boolean)
      .sort()[0];
  return store.data.members
    .map((m) => ({ name: m.name, first: firstDay(m.name) }))
    .filter((p) => p.first)
    .sort((a, b) => (same(a.name, store.me) ? -1 : same(b.name, store.me) ? 1 : a.first.localeCompare(b.first) || a.name.localeCompare(b.name)));
}

export function renderTimeline() {
  const trips = stays();
  const crew = people();
  if (!crew.length) return emptyState('Nothing on the timeline yet', 'Add a city stay (even a rough plan) or RSVP to a match, and you’ll show up here.', '<a class="btn btn--primary" href="#/trip">Go to My trip</a>');

  const dates = trips.flatMap((t) => [t.arrival, t.departure]).sort();
  const from = [TOURNAMENT.start, dates[0]].filter(Boolean).sort()[0];
  const to = [TOURNAMENT.end, dates.at(-1)].filter(Boolean).sort().at(-1);
  const days = dayList(from, to);
  const idx = (d) => daysBetween(from, d);
  const today = new Date().toISOString().slice(0, 10);
  const matchDays = new Set(store.data.matches.map((m) => m.date));

  // Header: months, then each day.
  const months = [];
  days.forEach((d) => {
    const mo = MO[parseDate(d).getMonth()];
    if (months.at(-1)?.mo === mo) months.at(-1).n++;
    else months.push({ mo, n: 1 });
  });
  const head = `<tr class="ctl-months"><th class="ctl-corner" rowspan="2"><span>Tap a bar or a city</span></th>
      <th class="ctl-track"><div class="ctl-strip">${months.map((m) => `<span style="flex:${m.n}"><b>${m.mo}</b></span>`).join('')}</div></th></tr>
    <tr class="ctl-days"><th class="ctl-track"><div class="ctl-strip">${days
      .map((d) => {
        const dt = parseDate(d);
        const wknd = dt.getDay() === 0 || dt.getDay() === 6;
        return `<span class="ctl-day ${wknd ? 'ctl-day--wknd' : ''} ${matchDays.has(d) ? '' : 'ctl-day--rest'} ${d === today ? 'ctl-day--today' : ''}"><small>${WD[dt.getDay()]}</small><b>${dt.getDate()}</b></span>`;
      })
      .join('')}</div></th></tr>`;

  // Who is in each city each day: stays (booked or planned), plus match days for people with no stay there that day.
  const cities = store.data.cities.map((c) => c.name);
  const counts = new Map(cities.map((c) => [c, days.map(() => ({ booked: new Set(), plan: new Set() }))]));
  for (const t of trips) {
    const per = counts.get(t.city);
    if (!per) continue;
    for (let i = Math.max(0, idx(t.arrival)); i <= Math.min(days.length - 1, idx(t.departure)); i++) per[i][isPlanning(t) ? 'plan' : 'booked'].add(t.member.toLowerCase());
  }
  for (const r of store.data.rsvps) {
    if (!isAttending(r.status)) continue;
    const m = sel.match(r.match);
    const per = m && counts.get(m.city);
    const i = m ? idx(m.date) : -1;
    if (per && per[i] && !per[i].plan.has(r.member.toLowerCase())) per[i].booked.add(r.member.toLowerCase());
  }
  const peak = Math.max(1, ...[...counts.values()].flatMap((per) => per.map((c) => new Set([...c.booked, ...c.plan]).size)));

  const cityRows = cities
    .map((city) => {
      const per = counts.get(city);
      const cityMatches = new Set(sel.matchesIn(city).map((m) => m.date));
      const cells = per
        .map((c, i) => {
          const n = new Set([...c.booked, ...c.plan]).size;
          const onlyPlan = n > 0 && c.booked.size === 0;
          const tip = `${city}, ${fmtDay(days[i])}: ${n} ${n === 1 ? 'person' : 'people'}${c.plan.size ? ` (${c.plan.size} planning)` : ''}${cityMatches.has(days[i]) ? ' · match day' : ''}`;
          return `<span class="ctl-n ${cityMatches.has(days[i]) ? 'ctl-n--match' : ''} ${onlyPlan ? 'ctl-n--plan' : ''}" style="--o:${n ? 0.25 + 0.75 * (n / peak) : 0}" title="${esc(tip)}">${n || ''}</span>`;
        })
        .join('');
      return `<tr class="ctl-city" style="${cityStyle(city)}"><th class="ctl-name"><a href="#/city/${slug(city)}"><span class="ctl-code">${esc(cityMeta(city).code)}</span>${esc(city)}</a></th>
        <td class="ctl-track"><div class="ctl-strip">${cells}</div></td></tr>`;
    })
    .join('');

  // People: stays as bars (noon to noon, so a same-day hop between cities lines up), matches as dots.
  const W = 100 / days.length; // % per day
  const personRows = crew
    .map(({ name }) => {
      const me = same(name, store.me);
      const bars = sel
        .tripsOf(name)
        .filter((t) => t.arrival && t.departure && t.departure >= t.arrival)
        .map((t) => {
          const a = idx(t.arrival);
          const n = Math.max(0.5, daysBetween(t.arrival, t.departure));
          const plan = isPlanning(t);
          const tip = `${t.city}: ${fmtRange(t.arrival, t.departure)}${plan ? ' (just planning)' : ''}`;
          // Your own bars open the stay to edit; anyone else's go to that city.
          const [open, close] = me ? [`<button type="button" data-act="editTrip" data-id="${esc(t.id)}"`, '</button>'] : [`<a href="#/city/${slug(t.city)}"`, '</a>'];
          return `${open} class="ctl-bar ${plan ? 'ctl-bar--plan' : ''}" style="left:${(a + 0.5) * W}%;width:${n * W}%;${cityStyle(t.city)}" title="${esc(tip)}"><span>${esc(cityMeta(t.city).code)}</span>${close}`;
        })
        .join('');
      const dots = store.data.rsvps
        .filter((r) => same(r.member, name) && r.status !== 'Skipping')
        .map((r) => ({ r, m: sel.match(r.match) }))
        .filter((x) => x.m && inRange(x.m.date, from, to))
        .map(
          ({ r, m }) =>
            `<button class="ctl-dot ${isAttending(r.status) ? '' : 'ctl-dot--maybe'}" data-act="openMatch" data-id="${m.id}" style="left:${(idx(m.date) + 0.5) * W}%;${cityStyle(m.city)}" title="${esc(`#${m.id} in ${m.city}, ${fmtDay(m.date)}: ${r.status}`)}"></button>`,
        )
        .join('');
      return `<tr class="ctl-person ${me ? 'ctl-person--me' : ''}"><th class="ctl-name"><a href="#/crew/${encodeURIComponent(name)}">${avatar(name, { size: 'sm' })}<span>${esc(name)}${me ? ' <em>(you)</em>' : ''}</span></a></th>
        <td class="ctl-track"><div class="ctl-lane">${bars}${dots}</div></td></tr>`;
    })
    .join('');

  const quiet = store.data.members.length - crew.length;

  return `<div class="sched-wrap ctl-wrap" style="--days:${days.length}">
      <div class="sched-frozen" aria-hidden="true"><div class="sched-frozen__clip"></div></div>
      <div class="sched-scroll" tabindex="0" aria-label="Crew timeline. Scroll sideways for more days.">
        <table class="ctl">
          <thead>${head}</thead>
          <tbody>
            <tr class="ctl-sec"><th class="ctl-name">Where the crew is</th><td class="ctl-track"></td></tr>
            ${cityRows}
            <tr class="ctl-sec"><th class="ctl-name">Who’s where</th><td class="ctl-track"></td></tr>
            ${personRows}
          </tbody>
        </table>
      </div>
    </div>
    <p class="sched-key ctl-key">
      <span><span class="ctl-key__bar"></span> booked</span>
      <span><span class="ctl-key__bar ctl-key__bar--plan"></span> just planning</span>
      <span><span class="ctl-dot ctl-dot--key"></span> going to a match</span>
      <span><span class="ctl-dot ctl-dot--maybe ctl-dot--key"></span> interested</span>
      <span><span class="ctl-key__n">3</span> people in a city that day</span>
      <span><span class="ctl-key__m"></span> match in that city</span>
    </p>
    ${quiet > 0 ? `<p class="muted small">${quiet} ${quiet === 1 ? 'person hasn’t' : 'people haven’t'} added any dates or matches yet.</p>` : ''}`;
}
