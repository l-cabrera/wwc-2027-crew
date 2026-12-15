// "My trip": your city stays in order, with your matches and plans inside each,
// who else is in town, and nudges for matches with no travel logged.

import { store, sel } from '../store.js';
import { esc, same, slug, fmtDay, fmtWeekday, fmtTime, fmtRange, daysBetween, inRange, cityMeta, cityStyle, placeIcon, isPlanning } from '../util.js';
import { avatar, statusPill, emptyState, sectionTitle } from '../ui.js';
import { teamsHtml, openMatch } from './matches.js';
import { openTripForm, openTicketForm, copyText, addDays, TICKET_HELP } from './forms.js';
import { placeCard } from './city.js';

const plural = (n, one, many) => (n === 1 ? one : many);

/** One purchase number: big and tap-to-copy, with the matches it covers. */
export function ticketCard(k, { editable = false } = {}) {
  const ms = k.matches.map((id) => sel.match(id)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
  return `<article class="ticket">
    <div class="ticket__top">
      <button class="ticket__number" data-act="copyCode" data-code="${esc(k.number)}" title="Copy">${esc(k.number)}<span class="ticket__copy">Copy</span></button>
      <span class="ticket__seats">${k.seats} ${plural(k.seats, 'seat', 'seats')}</span>
      ${editable ? `<button class="btn btn--sm btn--ghost" data-act="editTicket" data-id="${esc(k.id)}">Edit</button>` : ''}
    </div>
    ${
      ms.length
        ? `<div class="ticket__matches">${ms
            .map((m) => `<button class="ticket__match" data-act="openMatchFromTrip" data-id="${m.id}" style="${cityStyle(m.city)}"><b>#${m.id}</b> ${fmtDay(m.date)} · ${esc(cityMeta(m.city).code)}</button>`)
            .join('')}</div>`
        : '<p class="muted small">No matches picked yet.</p>'
    }
    ${k.notes ? `<p class="ticket__notes">${esc(k.notes)}</p>` : ''}
  </article>`;
}
const nights = (a, b) => (a && b ? Math.max(0, daysBetween(a, b)) : 0);

function matchRow(m, r) {
  return `<li><button class="it-row" data-act="openMatchFromTrip" data-id="${m.id}">
    <span class="it-row__date"><b>${fmtDay(m.date)}</b>${fmtWeekday(m.date)}</span>
    <span class="it-row__main">⚽ ${teamsHtml(m.matchup)}<span class="it-row__sub">#${m.id} · ${m.time ? fmtTime(m.time) + ' · ' : ''}${esc(m.stage)} · ${esc(m.stadium)}</span></span>
    ${statusPill(r.status)}
  </button></li>`;
}

function placeRow(p) {
  return `<li><a class="it-row" href="#/city/${slug(p.city)}">
    <span class="it-row__date"><b>${fmtDay(p.date)}</b>${fmtWeekday(p.date)}</span>
    <span class="it-row__main">${placeIcon(p.category)} ${esc(p.title)}<span class="it-row__sub">${p.time ? esc(p.time) + ' · ' : ''}${p.going.length} going</span></span>
  </a></li>`;
}

export function render() {
  const me = store.me;
  const legs = sel.tripsOf(me).sort((a, b) => (a.arrival || '').localeCompare(b.arrival || ''));
  const rsvps = sel
    .myRsvps()
    .filter((r) => r.status !== 'Skipping')
    .map((r) => ({ r, m: sel.match(r.match) }))
    .filter((x) => x.m)
    .sort((a, b) => a.m.date.localeCompare(b.m.date));
  const myPlaces = store.data.places.filter((p) => p.going.some((n) => same(n, me)));
  const tickets = sel.ticketsOf(me);

  const used = new Set();
  const stops = legs.map((leg) => {
    const ms = rsvps.filter((x) => x.m.city === leg.city && inRange(x.m.date, leg.arrival, leg.departure));
    ms.forEach((x) => used.add(x.m.id));
    const ps = myPlaces.filter((p) => p.city === leg.city && p.date && inRange(p.date, leg.arrival, leg.departure));
    ps.forEach((p) => used.add(p.id));
    return { type: 'leg', date: leg.arrival || '9999', leg, ms, ps };
  });
  rsvps.filter((x) => !used.has(x.m.id)).forEach((x) => stops.push({ type: 'orphan', date: x.m.date, ...x }));
  const someday = myPlaces.filter((p) => !used.has(p.id));
  stops.sort((a, b) => a.date.localeCompare(b.date));

  const cities = new Set([...legs.map((l) => l.city), ...rsvps.map((x) => x.m.city)]);
  const totalNights = legs.reduce((s, l) => s + nights(l.arrival, l.departure), 0);
  const first = stops[0]?.date;
  const countdown = Math.max(0, daysBetween(new Date().toISOString().slice(0, 10), first && first !== '9999' ? first : '2027-06-24'));

  const legHtml = ({ leg, ms, ps }) => {
    const town = sel.inTown(leg.city, leg.arrival, leg.departure, me);
    const items = [...ms.map((x) => ({ d: x.m.date, html: matchRow(x.m, x.r) })), ...ps.map((p) => ({ d: p.date, html: placeRow(p) }))].sort((a, b) => a.d.localeCompare(b.d));
    const plan = isPlanning(leg);
    return `<article class="leg ${plan ? 'leg--plan' : ''}" style="${cityStyle(leg.city)}">
      <header class="leg__head">
        <a class="leg__city" href="#/city/${slug(leg.city)}"><span class="leg__code">${esc(cityMeta(leg.city).code)}</span>${esc(leg.city)}</a>
        <span class="leg__btns">
          ${plan ? `<button class="btn btn--sm" data-act="bookTrip" data-id="${esc(leg.id)}">I booked it</button>` : ''}
          <button class="btn btn--sm btn--ghost" data-act="editTrip" data-id="${esc(leg.id)}">Edit</button>
        </span>
      </header>
      <p class="leg__dates"><b>${fmtRange(leg.arrival, leg.departure)}</b> · ${nights(leg.arrival, leg.departure)} nights${plan ? ' <span class="plan-tag">Planning</span>' : leg.landing ? ` · lands ${esc(leg.landing.toLowerCase())}` : ''}</p>
      ${
        plan && !leg.lodging && !leg.lodgingName && !leg.address
          ? ''
          : `<p class="leg__lodging">${leg.lodging ? `<span class="tag tag--solid">${esc(leg.lodging)}</span>` : '<span class="tag">Lodging TBD</span>'}
        ${esc([leg.lodgingName, leg.address].filter(Boolean).join(' · '))}</p>`
      }
      ${leg.notes ? `<p class="leg__notes">✈ ${esc(leg.notes)}</p>` : ''}
      ${items.length ? `<ul class="it-list">${items.map((i) => i.html).join('')}</ul>` : ''}
      <div class="leg__town">${
        town.length
          ? `<span class="leg__town-label">In town with you</span><span class="leg__people">${town
              .map((p) => `<span class="person">${avatar(p.name, { size: 'sm' })}${esc(p.name)} <small>${fmtRange(p.from, p.to)}</small></span>`)
              .join('')}</span>`
          : `<span class="muted">No one else logged here for these dates yet.</span>`
      }</div>
    </article>`;
  };

  const orphanHtml = ({ m, r }) => `<article class="orphan" style="${cityStyle(m.city)}">
    <ul class="it-list">${matchRow(m, r)}</ul>
    <p class="orphan__warn">No ${esc(m.city)} stay logged for ${fmtDay(m.date)}.
      <button class="link-btn" data-act="addTripFor" data-city="${esc(m.city)}" data-date="${m.date}">Add it →</button></p>
  </article>`;

  return `<section class="page">
    <div class="trip-hero">
      <div class="trip-hero__shapes" aria-hidden="true"><i></i><i></i></div>
      <p class="trip-hero__kicker">My trip</p>
      <h1 class="trip-hero__name">${esc(me)}</h1>
      <div class="trip-hero__stats">
        <span><b>${rsvps.length}</b> ${plural(rsvps.length, 'match', 'matches')}</span>
        <span><b>${cities.size}</b> ${plural(cities.size, 'city', 'cities')}</span>
        <span><b>${totalNights}</b> ${plural(totalNights, 'night', 'nights')}</span>
        <span><b>${myPlaces.length}</b> ${plural(myPlaces.length, 'plan', 'plans')}</span>
      </div>
      <p class="trip-hero__count">${countdown ? `${countdown} ${plural(countdown, 'day', 'days')} to go` : 'Bom jogo! ⚽'}</p>
    </div>
    <div class="btn-row">
      <button class="btn btn--primary" data-act="addTripFor">+ Add a city stay</button>
      <a class="btn" href="#/matches">Pick matches</a>
      <button class="btn" data-act="openCitiesMap">🗺 Show map of host cities</button>
    </div>
    ${
      stops.length
        ? `<div class="timeline">${stops.map((s) => (s.type === 'leg' ? legHtml(s) : orphanHtml(s))).join('')}</div>`
        : emptyState('Your trip is a blank page', 'Start by RSVPing to a few matches, then add where you’re staying in each city.', '<a class="btn btn--primary" href="#/matches">Browse matches</a>')
    }
    ${sectionTitle('My ticket purchase numbers', '<button class="btn btn--sm" data-act="addTicket">+ Add</button>')}
    <p class="ticket-help">${TICKET_HELP} Add yours once you’ve bought.</p>
    ${
      tickets.length
        ? `<div class="ticket-list">${tickets.map((k) => ticketCard(k, { editable: true })).join('')}</div>`
        : `<p class="muted">No purchase numbers yet.</p>`
    }
    ${someday.length ? `${sectionTitle('Plans you’re in')}<div class="place-list">${someday.map((p) => placeCard(p, { showCity: true })).join('')}</div>` : ''}
  </section>`;
}

export const actions = {
  openMatchFromTrip: (el) => openMatch(el.dataset.id),
  editTrip(el) {
    const t = store.data.trips.find((x) => x.id === el.dataset.id);
    if (t) openTripForm(t);
  },
  /** "I booked it": the same stay, switched to booked, to fill in flights and lodging. */
  bookTrip(el) {
    const t = store.data.trips.find((x) => x.id === el.dataset.id);
    if (t) openTripForm(t, { plan: 'Booked' });
  },
  addTicket: (el) => openTicketForm(null, el.dataset.match ? { matches: [Number(el.dataset.match)] } : {}),
  editTicket(el) {
    const k = store.data.tickets.find((x) => x.id === el.dataset.id);
    if (k) openTicketForm(k);
  },
  copyCode: (el) => copyText(el.dataset.code, `Copied ${el.dataset.code} ✓`),
  copyCodes: (el) => copyText(el.dataset.codes.split('|').join('\n'), 'Copied all purchase numbers ✓'),
  addTripFor(el) {
    const { city, date } = el.dataset;
    openTripForm(null, city ? { city, arrival: date ? addDays(date, -1) : '', departure: date ? addDays(date, 1) : '' } : {});
  },
};
