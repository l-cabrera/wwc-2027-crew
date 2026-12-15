// One host city: who's in town (timeline), shared Airbnb board, plans, matches, guide.

import { store, sel } from '../store.js';
import { esc, same, slug, fmtDay, fmtWeekday, fmtRange, daysBetween, rangesOverlap, isAttending, isPlanning, cityMeta, cityStyle, COLORS, memberColor, placeIcon } from '../util.js';
import { avatar, avatarStack, cityChevron, sectionTitle, emptyState, run } from '../ui.js';
import { matchCard } from './matches.js';
import { openTripForm, openPlaceForm, canEditPlace, addDays } from './forms.js';

export const findCity = (citySlug) => store.data.cities.find((c) => slug(c.name) === citySlug);

const nights = (a, b) => (a && b ? Math.max(0, daysBetween(a, b)) : 0);
const overlapNights = (a1, b1, a2, b2) => {
  if (!rangesOverlap(a1, b1, a2, b2)) return -1;
  return Math.max(0, daysBetween(a1 > a2 ? a1 : a2, b1 < b2 ? b1 : b2));
};

/** Comma list → chips, without splitting inside parentheses. */
const chips = (text) =>
  String(text || '')
    .split(/,\s*(?![^()]*\))/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `<span class="tag">${esc(s)}</span>`)
    .join('');

export function placeCard(p, { showCity = false } = {}) {
  const imIn = p.going.some((n) => same(n, store.me));
  const when = p.date ? `${fmtWeekday(p.date)} ${fmtDay(p.date)}${p.time ? ' · ' + esc(p.time) : ''}` : 'Anytime';
  return `<article class="place ${imIn ? 'place--in' : ''}">
    <div class="place__icon" aria-hidden="true">${placeIcon(p.category)}</div>
    <div class="place__body">
      <h4 class="place__title">${esc(p.title)}</h4>
      <p class="place__when">${when}${showCity ? ` · ${esc(p.city)}` : ''}</p>
      ${p.notes ? `<p class="place__notes">${esc(p.notes)}</p>` : ''}
      ${p.link ? `<a class="place__link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
      <div class="place__crew">${avatarStack(p.going, 6)}<span>${p.going.length} in · added by ${esc(p.addedBy)}</span></div>
    </div>
    <div class="place__actions">
      <button class="btn btn--sm ${imIn ? 'btn--in' : 'btn--primary'}" data-act="joinPlace" data-id="${esc(p.id)}" data-join="${imIn ? '' : '1'}">${imIn ? '✓ I’m in' : 'I’m in'}</button>
      ${canEditPlace(p) ? `<button class="btn btn--sm btn--ghost" data-act="editPlace" data-id="${esc(p.id)}">Edit</button>` : ''}
    </div>
  </article>`;
}

function townChart(city) {
  const trips = sel.tripsIn(city).filter((t) => t.arrival && t.departure).sort((a, b) => a.arrival.localeCompare(b.arrival));
  const matchDays = sel.matchesIn(city);
  const withTrip = new Set(trips.map((t) => t.member.toLowerCase()));
  const matchOnly = new Map();
  store.data.rsvps.forEach((r) => {
    if (!isAttending(r.status) || withTrip.has(r.member.toLowerCase())) return;
    const m = sel.match(r.match);
    if (m?.city !== city) return;
    matchOnly.set(r.member, [...(matchOnly.get(r.member) || []), m.date]);
  });
  if (!trips.length && !matchOnly.size) return emptyState('Nobody has logged travel here yet', 'Add your stay so the crew can find you.');

  // Zoom to the days the crew is actually here (plus a day either side).
  const crewDates = [...trips.flatMap((t) => [t.arrival, t.departure]), ...[...matchOnly.values()].flat()].sort();
  const from = addDays(crewDates[0], -1);
  const to = addDays(crewDates.at(-1), 1);
  const span = daysBetween(from, to) + 1;
  const pos = (d) => (daysBetween(from, d) / span) * 100;
  const w = (a, b) => ((daysBetween(a, b) + 1) / span) * 100;
  const visibleMatches = matchDays.filter((m) => m.date >= from && m.date <= to);

  const row = (name, dates, inner) => `<div class="tl-row ${same(name, store.me) ? 'tl-row--me' : ''}">
    <span class="tl-name">${avatar(name, { size: 'sm' })}<span><b>${esc(name)}</b><small>${dates}</small></span></span>
    <div class="tl-track">${inner}</div></div>`;

  return `<div class="tl">
    <div class="tl-row tl-row--axis"><span class="tl-name"></span><div class="tl-track">
      ${visibleMatches.map((m) => `<span class="tl-match" style="left:${pos(m.date)}%;width:${w(m.date, m.date)}%" title="Match #${m.id}, ${fmtDay(m.date)}">⚽</span>`).join('')}
    </div></div>
    ${trips
      .map((t) =>
        row(
          t.member,
          fmtRange(t.arrival, t.departure),
          `<span class="tl-bar ${isPlanning(t) ? 'tl-bar--plan' : ''}" style="left:${pos(t.arrival)}%;width:${w(t.arrival, t.departure)}%;--bar:${COLORS[memberColor(sel.member(t.member))]}" title="${esc(t.member)}: ${fmtRange(t.arrival, t.departure)}${isPlanning(t) ? ' (just planning)' : ''}"></span>`,
        ),
      )
      .join('')}
    ${[...matchOnly]
      .map(([name, ds]) =>
        row(
          name,
          'match days only',
          ds.map((d) => `<span class="tl-dot" style="left:${pos(d)}%;width:${w(d, d)}%;--bar:${COLORS[memberColor(sel.member(name))]}" title="Match day ${fmtDay(d)}"></span>`).join(''),
        ),
      )
      .join('')}
    <div class="tl-row tl-row--axis tl-row--labels"><span class="tl-name"></span><div class="tl-track">
      <span style="left:0">${fmtDay(from)}</span><span style="right:0">${fmtDay(to)}</span>
    </div></div>
    <p class="tl-legend">${visibleMatches.length ? '⚽ = match day · ' : ''}${matchOnly.size ? 'dots = going to a match but no stay logged yet · ' : ''}bars = stays${trips.some(isPlanning) ? ' (dashed = just planning)' : ''}</p>
  </div>`;
}

function airbnbBoard(city) {
  const all = sel.tripsIn(city);
  const open = all.filter((t) => t.lodging === 'Open to Joint Airbnb');
  const booked = all.filter((t) => t.lodging === 'Booked' && (t.lodgingName || t.address));
  const mine = sel.tripsOf(store.me).filter((t) => t.city === city);

  const cta = !mine.length
    ? `<button class="btn btn--primary" data-act="addTrip" data-city="${esc(city)}">Add your ${esc(city)} stay</button>`
    : mine.some((t) => t.lodging === 'Open to Joint Airbnb')
      ? `<p class="muted">You're on the list. Reach out to the others above to team up.</p>`
      : mine[0].lodging === 'Booked'
        ? ''
        : `<button class="btn btn--primary" data-act="openToShare" data-id="${esc(mine[0].id)}">I'm open to sharing too</button>`;

  const card = (t) => {
    const ov = mine.filter((m) => m.id !== t.id).map((m) => overlapNights(m.arrival, m.departure, t.arrival, t.departure)).reduce((a, b) => Math.max(a, b), -1);
    return `<li class="bnb ${same(t.member, store.me) ? 'bnb--me' : ''}">
      ${avatar(t.member)}
      <div><b>${esc(t.member)}</b>${same(t.member, store.me) ? ' <em>(you)</em>' : ''}${isPlanning(t) ? ' <span class="plan-tag">Planning</span>' : ''}
        <span class="bnb__dates">${fmtRange(t.arrival, t.departure)} · ${nights(t.arrival, t.departure)} nights</span>
        ${t.address || t.notes ? `<span class="bnb__notes">${esc([t.address, t.notes].filter(Boolean).join(' · '))}</span>` : ''}
      </div>
      ${ov > 0 ? `<span class="bnb__match">${ov} nights overlap</span>` : ov === 0 ? `<span class="bnb__match bnb__match--soft">1 day overlap</span>` : ''}
    </li>`;
  };

  return `${open.length ? `<ul class="bnb-list">${open.map(card).join('')}</ul>` : '<p class="muted">Nobody is looking for a shared place here yet.</p>'}
    ${cta ? `<div class="btn-row">${cta}</div>` : ''}
    ${
      booked.length
        ? `<h4 class="sub-h">Already booked</h4><ul class="booked-list">${booked
            .map((t) => `<li>${avatar(t.member, { size: 'sm' })} <b>${esc(t.member)}</b> · ${esc([t.lodgingName, t.address].filter(Boolean).join(', '))} <span class="muted">${fmtRange(t.arrival, t.departure)}</span></li>`)
            .join('')}</ul>`
        : ''
    }`;
}

export function render(citySlug) {
  const c = findCity(citySlug);
  if (!c) return `<section class="page">${emptyState('City not found', '', '<a class="btn" href="#/trip">My trip</a>')}</section>`;
  const city = c.name;
  const matches = sel.matchesIn(city);
  const places = sel.placesIn(city).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || ''));
  const crew = new Set([...sel.tripsIn(city).map((t) => t.member), ...store.data.rsvps.filter((r) => isAttending(r.status) && sel.match(r.match)?.city === city).map((r) => r.member)]);
  const sharers = sel.tripsIn(city).filter((t) => t.lodging === 'Open to Joint Airbnb').length;
  const crewMatches = matches.filter((m) => sel.rsvpsFor(m.id).some((r) => r.status !== 'Skipping'));

  return `<section class="page page--city" style="${cityStyle(city)}">
    <a class="back" href="#/trip">← My trip</a> <button class="back back--btn" data-act="openCitiesMap">🗺 All host cities</button>
    ${cityChevron(city, { big: true, sub: esc(c.travelDates || '') })}
    <div class="stats">
      <div class="stat"><b>${matches.length}</b><span>matches</span></div>
      <div class="stat"><b>${crew.size}</b><span>crew coming</span></div>
      <div class="stat"><b>${sharers}</b><span>open to share</span></div>
      <div class="stat"><b>${places.length}</b><span>plans</span></div>
    </div>

    ${sectionTitle("Who's in town", `<button class="btn btn--sm" data-act="addTrip" data-city="${esc(city)}">+ My stay</button>`)}
    ${townChart(city)}

    ${sectionTitle('Share an Airbnb')}
    ${airbnbBoard(city)}

    ${sectionTitle('Places & plans', `<button class="btn btn--sm" data-act="addPlace" data-city="${esc(city)}">+ Add</button>`)}
    ${places.length ? `<div class="place-list">${places.map((p) => placeCard(p)).join('')}</div>` : emptyState('No plans yet', 'Add a bar, a beach day or a watch party and let people join.')}

    ${sectionTitle(`Matches in ${city}`, crewMatches.length ? `<span class="muted">${crewMatches.length} with crew</span>` : '')}
    <div class="match-grid">${matches.map((m) => matchCard(m, { compact: true })).join('')}</div>

    ${sectionTitle('Crew guide')}
    <div class="guide">
      <div class="guide__block"><h4>Where to stay</h4><div class="tags">${chips(c.neighborhoods)}</div>${c.accommodation ? `<p>${esc(c.accommodation)}</p>` : ''}</div>
      <div class="guide__block"><h4>Nightlife</h4><div class="tags">${chips(c.nightlife)}</div></div>
      <div class="guide__block"><h4>Between games</h4><div class="tags">${chips(c.mustVisit)}</div></div>
      ${c.lodgingStatus ? `<p class="muted small">Group lodging status in the sheet: <b>${esc(c.lodgingStatus)}</b></p>` : ''}
    </div>
  </section>`;
}

export const actions = {
  addTrip: (el) => openTripForm(null, { city: el.dataset.city }),
  addPlace: (el) => openPlaceForm(el.dataset.city),
  editPlace(el) {
    const p = store.data.places.find((x) => x.id === el.dataset.id);
    if (p) openPlaceForm(p.city, p);
  },
  joinPlace(el) {
    const join = !!el.dataset.join;
    run(() => store.act('togglePlaceJoin', { id: el.dataset.id, join }), join ? 'You’re in ✓' : 'Removed you from this plan');
  },
  openToShare(el) {
    const t = store.data.trips.find((x) => x.id === el.dataset.id);
    if (t) run(() => store.act('saveTrip', { trip: { ...t, lodging: 'Open to Joint Airbnb' } }), 'You’re on the Airbnb list ✓');
  },
};

