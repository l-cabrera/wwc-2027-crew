// "Crew": everyone in the group, and a page per person with their matches,
// travel and plans, so friends can line their trips up.

import { store, sel } from '../store.js';
import { esc, same, slug, fmtDay, fmtWeekday, fmtTime, fmtRange, isAttending, isPlanning, placeIcon } from '../util.js';
import { avatar, statusPill, emptyState, sectionTitle } from '../ui.js';
import { teamsHtml } from './matches.js';
import { ticketCard } from './trip.js';
import { renderTimeline } from './crewtimeline.js';
import { STORAGE_PREFIX } from '../api.js';
import { squadSwitch } from './squad.js';

const VIEW_KEY = STORAGE_PREFIX + 'crew-view';
let view = localStorage.getItem(VIEW_KEY) === 'timeline' ? 'timeline' : 'people';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function rsvpsOf(name) {
  return store.data.rsvps
    .filter((r) => same(r.member, name) && r.status !== 'Skipping')
    .map((r) => ({ r, m: sel.match(r.match) }))
    .filter((x) => x.m)
    .sort((a, b) => a.m.date.localeCompare(b.m.date) || a.m.id - b.m.id);
}

/** People worth listing: signed in (has a PIN), or with anything in the sheet. */
function crewList() {
  return sel.people().filter(
    (m) => m.hasPin || same(m.name, store.me) || store.data.rsvps.some((r) => same(r.member, m.name)) || sel.tripsOf(m.name).length,
  );
}

function summary(name) {
  const rs = rsvpsOf(name);
  const going = rs.filter((x) => isAttending(x.r.status)).length;
  const maybe = rs.length - going;
  const cities = [...new Set(sel.tripsOf(name).map((t) => t.city).filter(Boolean))];
  const bits = [];
  if (going) bits.push(`<b>${going} going</b>`);
  if (maybe) bits.push(`${maybe} maybe`);
  if (cities.length) bits.push(`in ${cities.map(esc).join(', ')}`);
  return bits.join(' · ') || 'No plans yet';
}

/** Matches both people have RSVP'd to (any status). */
function shared(a, b) {
  const mineIds = new Set(rsvpsOf(b).map((x) => x.m.id));
  return rsvpsOf(a).filter((x) => mineIds.has(x.m.id));
}

export function render(arg) {
  return arg ? renderPerson(arg) : renderList();
}

function renderList() {
  const viewBtn = (k, label) => `<button class="seg__btn ${view === k ? 'on' : ''}" data-act="setCrewView" data-v="${k}">${label}</button>`;
  const toggle = `<div class="seg seg--view" role="group" aria-label="View">${viewBtn('people', '☺ People')}${viewBtn('timeline', '▤ Timeline')}</div>`;
  const squadBar = `<div class="squad-bar">${squadSwitch()}<button class="btn btn--sm squad-bar__edit" data-act="openSquad">${store.squad.length ? '✎ Edit squad' : '★ Build your squad'}</button></div>`;
  if (view === 'timeline') {
    return `<section class="page">
      <header class="page-head page-head--row"><div><h1>The crew</h1><p>Who’s where, day by day. Dashed = just planning.</p></div>${toggle}</header>
      ${squadBar}
      ${renderTimeline()}
    </section>`;
  }
  const people = crewList().sort((a, b) => (same(a.name, store.me) ? -1 : same(b.name, store.me) ? 1 : a.name.localeCompare(b.name)));
  const rows = people
    .map((m) => {
      const both = same(m.name, store.me) ? 0 : shared(m.name, store.me).length;
      return `<a class="crew-row" href="#/crew/${encodeURIComponent(m.name)}" data-search="${esc(m.name.toLowerCase())}">
        ${avatar(m.name, { size: 'lg' })}
        <span class="crew-row__main"><b>${esc(m.name)}${same(m.name, store.me) ? ' <span class="muted">(you)</span>' : ''}</b>
          <span class="crew-row__sub">${summary(m.name)}</span></span>
        ${both ? `<span class="crew-row__both" title="Matches you both RSVP'd to">${both} with you</span>` : ''}
        <span class="crew-row__go">→</span>
      </a>`;
    })
    .join('');
  return `<section class="page">
    <header class="page-head page-head--row"><div><h1>The crew</h1><p>${plural(people.length, 'person', 'people')}. Tap someone to see their matches and travel.</p></div>${toggle}</header>
    ${squadBar}
    ${store.squad.length ? '' : '<p class="squad-hint">Lots of people? Pick the ones you’re going with, then switch between just them and everyone.</p>'}
    ${people.length > 8 ? `<label class="field crew-search"><span class="sr-only">Find someone</span><input type="search" data-input="filterCrew" placeholder="Find someone…" autocomplete="off"></label>` : ''}
    <div class="crew-list">${rows || emptyState('Nobody here yet')}</div>
  </section>`;
}

function matchRow({ m, r }, withMe) {
  const mine = withMe && sel.myRsvp(m.id);
  return `<li><button class="it-row" data-act="openMatch" data-id="${m.id}">
    <span class="it-row__date"><b>${fmtDay(m.date)}</b>${fmtWeekday(m.date)}</span>
    <span class="it-row__main">⚽ ${teamsHtml(m.matchup)}<span class="it-row__sub">#${m.id} · ${m.time ? fmtTime(m.time) + ' · ' : ''}${esc(m.city)}${r.qty > 1 ? ` · party of ${r.qty}` : ''}${r.notes ? ` · “${esc(r.notes)}”` : ''}${mine && mine.status !== 'Skipping' ? ' · <b>you too</b>' : ''}</span></span>
    ${statusPill(r.status)}
  </button></li>`;
}

const GROUPS = [
  ['Going', (s) => s === 'Going'],
  ['Has extra tickets', (s) => s === 'Extra Ticket'],
  ['Needs a ticket', (s) => s === 'Need Ticket'],
  ['Interested', (s) => s === 'Interested'],
];

function renderPerson(name) {
  const m = store.data.members.find((x) => same(x.name, name)) || { name };
  const isMe = same(m.name, store.me);
  const rs = rsvpsOf(m.name);
  const trips = sel.tripsOf(m.name).sort((a, b) => (a.arrival || '').localeCompare(b.arrival || ''));
  const plans = store.data.places.filter((p) => p.going.some((n) => same(n, m.name))).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const both = isMe ? [] : shared(m.name, store.me);
  const tickets = sel.ticketsOf(m.name);

  const matchSections = GROUPS.map(([title, f]) => {
    const list = rs.filter((x) => f(x.r.status));
    return list.length ? `${sectionTitle(`${title} · ${list.length}`)}<ul class="it-list">${list.map((x) => matchRow(x, !isMe)).join('')}</ul>` : '';
  }).join('');

  const tripRows = trips
    .map(
      (t) => `<li><a class="it-row" href="#/city/${slug(t.city)}">
        <span class="it-row__date"><b>${fmtDay(t.arrival) || '?'}</b>${fmtWeekday(t.arrival)}</span>
        <span class="it-row__main">📍 ${esc(t.city)}${isPlanning(t) ? ' <span class="plan-tag">Planning</span>' : ''}<span class="it-row__sub">${fmtRange(t.arrival, t.departure)}${t.lodging ? ' · ' + esc(t.lodging) : ''}${t.lodgingName ? ' · ' + esc(t.lodgingName) : ''}</span></span>
      </a></li>`,
    )
    .join('');

  const planRows = plans
    .map(
      (p) => `<li><a class="it-row" href="#/city/${slug(p.city)}">
        <span class="it-row__date"><b>${fmtDay(p.date) || 'TBD'}</b>${fmtWeekday(p.date)}</span>
        <span class="it-row__main">${placeIcon(p.category)} ${esc(p.title)}<span class="it-row__sub">${esc(p.city)} · ${p.going.length} going</span></span>
      </a></li>`,
    )
    .join('');

  return `<section class="page">
    <a class="back" href="#/crew">← Crew</a>
    <header class="person-head">
      ${avatar(m.name, { size: 'xl' })}
      <div><h1>${esc(m.name)}${isMe ? ' <span class="muted">(you)</span>' : ''}</h1><p>${summary(m.name)}</p>
        ${isMe ? '' : `<p class="person-squad"><button class="btn btn--sm ${store.inSquad(m.name) ? 'btn--in' : ''}" data-act="toggleSquad" data-name="${esc(m.name)}">${store.inSquad(m.name) ? '★ In your squad' : '☆ Add to my squad'}</button></p>`}
        ${m.email || isMe ? `<p class="person-contact">${m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : ''}${isMe ? `<button class="link-btn" data-act="editProfile">${m.email ? 'Edit profile' : 'Edit name · add email'}</button>` : ''}</p>` : ''}</div>
    </header>
    ${both.length ? `<p class="person-both">🤝 You're both down for <b>${plural(both.length, 'match', 'matches')}</b>: ${both.map((x) => `<button class="link-btn" data-act="openMatch" data-id="${x.m.id}">#${x.m.id} ${fmtDay(x.m.date)}</button>`).join(', ')}</p>` : ''}
    ${matchSections || emptyState(isMe ? "You haven't RSVP'd to any matches yet" : `${m.name} hasn't RSVP'd to any matches yet`)}
    ${tripRows ? `${sectionTitle('Travel')}<ul class="it-list">${tripRows}</ul>` : ''}
    ${tickets.length ? `${sectionTitle('Ticket purchase numbers')}<p class="ticket-help">Buying for one of these matches? Enter ${isMe ? 'your' : `${esc(m.name)}’s`} number to try to sit together.</p><div class="ticket-list">${tickets.map((k) => ticketCard(k, { editable: isMe })).join('')}</div>` : ''}
    ${planRows ? `${sectionTitle('Plans')}<ul class="it-list">${planRows}</ul>` : ''}
  </section>`;
}

export const actions = {
  setCrewView(el) {
    view = el.dataset.v;
    localStorage.setItem(VIEW_KEY, view);
    store.emit();
  },
  filterCrew(input) {
    const q = input.value.trim().toLowerCase();
    document.querySelectorAll('.crew-row').forEach((el) => (el.hidden = !!q && !el.dataset.search.includes(q)));
  },
};
