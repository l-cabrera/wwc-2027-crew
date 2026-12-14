// Shared forms (bottom sheets): a travel leg, and a place/plan in a city.

import { store, sel } from '../store.js';
import { esc, LODGING, LANDING, PLACE_CATEGORIES, TOURNAMENT, cityStyle, same, fmtDay, fmtWeekday, cityMeta } from '../util.js';
import { openSheet, run, formData, toast } from '../ui.js';
import { sideText } from '../teams.js';

const opts = (list, current, blank = '') =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  list.map((v) => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('');

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

const PLAN_COPY = {
  Planning: {
    lede: 'Rough dates are fine. The crew sees it as a plan (dashed) until you mark it booked.',
    notes: 'Notes',
    notesHint: 'e.g. flexible by a day or two, want to catch #19',
  },
  Booked: {
    lede: 'One entry per city: when you land, when you leave, and where you sleep.',
    notes: 'Flight info & notes',
    notesHint: 'e.g. UA 129, lands 7:05am',
  },
};

/**
 * Add or edit one travel leg (a stay in one city). New stays start as plans;
 * pass `{ plan: 'Booked' }` in the trip or prefill to open it as booked.
 */
export function openTripForm(trip = null, prefill = {}) {
  const t = { city: '', arrival: '', departure: '', landing: '', lodging: '', lodgingName: '', address: '', notes: '', plan: 'Planning', ...(trip || {}), ...prefill };
  if (trip && !trip.plan && !prefill.plan) t.plan = 'Booked'; // rows from before plans existed
  const cities = store.data.cities.map((c) => c.name);
  const min = addDays(TOURNAMENT.start, -14);
  const max = addDays(TOURNAMENT.end, 14);
  const copy = PLAN_COPY[t.plan];

  openSheet(
    `<h2 class="sheet-title">${trip ? 'Edit travel' : 'Add a city stay'}</h2>
    <p class="sheet-lede" data-plan-lede>${copy.lede}</p>
    <form class="form" data-form="trip">
      <fieldset class="plan-pick"><legend class="sr-only">How sure is this?</legend>
        <label><input type="radio" name="plan" value="Planning" ${t.plan === 'Planning' ? 'checked' : ''}><span><b>Just planning</b><small>Rough dates, nothing booked</small></span></label>
        <label><input type="radio" name="plan" value="Booked" ${t.plan === 'Booked' ? 'checked' : ''}><span><b>Booked</b><small>Flight or a bed is sorted</small></span></label>
      </fieldset>
      <label class="field"><span>City</span>
        <select name="city" required>${opts(cities, t.city, 'Choose a host city')}</select>
      </label>
      <div class="form-row">
        <label class="field field--grow"><span>Arrive</span><input type="date" name="arrival" value="${esc(t.arrival)}" min="${min}" max="${max}" required></label>
        <label class="field field--grow" data-booked-only><span>Landing</span><select name="landing">${opts(LANDING, t.landing, '—')}</select></label>
      </div>
      <label class="field"><span>Leave</span><input type="date" name="departure" value="${esc(t.departure)}" min="${min}" max="${max}" required></label>
      <label class="field"><span>Where you're sleeping</span>
        <select name="lodging">${opts(LODGING, t.lodging, 'Not sure yet')}</select>
      </label>
      <div class="form-row" data-booked-only>
        <label class="field field--grow"><span>Hotel / Airbnb name</span><input name="lodgingName" maxlength="120" value="${esc(t.lodgingName)}"></label>
        <label class="field field--grow"><span>Neighborhood</span><input name="address" maxlength="200" value="${esc(t.address)}" placeholder="e.g. Ipanema"></label>
      </div>
      <label class="field"><span data-notes-label>${copy.notes}</span>
        <textarea name="notes" maxlength="400" rows="2" placeholder="${esc(copy.notesHint)}">${esc(t.notes)}</textarea>
      </label>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">${trip ? 'Save changes' : 'Add stay'}</button>
        ${trip ? '<button class="btn btn--ghost btn--danger" type="button" data-delete>Delete</button>' : ''}
      </div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        const showPlan = () => {
          const c = PLAN_COPY[form.plan.value] || PLAN_COPY.Booked;
          sheet.querySelector('[data-plan-lede]').textContent = c.lede;
          sheet.querySelector('[data-notes-label]').textContent = c.notes;
          form.notes.placeholder = c.notesHint;
          // Landing time and the place's name only matter once it's booked (kept if already filled in).
          sheet.querySelectorAll('[data-booked-only]').forEach((el) => {
            el.hidden = form.plan.value === 'Planning' && ![...el.querySelectorAll('input, select')].some((i) => i.value);
          });
        };
        showPlan();
        form.querySelectorAll('[name=plan]').forEach((r) => r.addEventListener('change', showPlan));
        form.arrival.addEventListener('change', () => {
          form.departure.min = form.arrival.value || min;
          if (form.departure.value && form.departure.value < form.arrival.value) form.departure.value = form.arrival.value;
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const d = formData(form);
          await run(() => store.act('saveTrip', { trip: { ...(trip || {}), ...d, id: trip?.id } }), trip ? 'Travel updated ✓' : 'Stay added ✓', {
            button: e.submitter || form.querySelector('[type=submit]'),
            close: true,
          });
        });
        sheet.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
          if (!confirm(`Delete your ${trip.city} stay?`)) return;
          await run(() => store.act('deleteTrip', { id: trip.id }), 'Deleted', { button: e.currentTarget, busyLabel: 'Deleting…', close: true });
        });
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Ticket purchase numbers
// ---------------------------------------------------------------------------

export const TICKET_HELP =
  'When someone in the crew buys tickets to the same match, they can enter your purchase number to try to get seats next to you, or at least close by.';

const matchLabel = (m) => {
  const [a, b] = String(m.matchup).split(/\s+vs?\s+/i);
  return `#${m.id} · ${fmtWeekday(m.date)} ${fmtDay(m.date)} · ${esc(b ? `${sideText(a)} v ${sideText(b)}` : m.matchup)} · ${esc(cityMeta(m.city).code)}`;
};

/** Add or edit one of your ticket purchase numbers and the matches it covers. */
export function openTicketForm(ticket = null, prefill = {}) {
  const k = { number: '', seats: 1, matches: [], notes: '', ...(ticket || {}), ...prefill };
  const chosen = new Set(k.matches.map(Number));
  const mine = new Set(sel.myRsvps().filter((r) => r.status !== 'Skipping').map((r) => r.match));
  const byDate = (a, b) => a.date.localeCompare(b.date) || a.id - b.id;
  const top = store.data.matches.filter((m) => mine.has(m.id) || chosen.has(m.id)).sort(byDate);
  const rest = store.data.matches.filter((m) => !mine.has(m.id) && !chosen.has(m.id)).sort(byDate);
  const box = (m) => `<label class="check-row"><input type="checkbox" name="matchIds" value="${m.id}" ${chosen.has(m.id) ? 'checked' : ''}><span>${matchLabel(m)}</span></label>`;

  openSheet(
    `<h2 class="sheet-title">${ticket ? 'Edit purchase number' : 'Add a purchase number'}</h2>
    <p class="sheet-lede">${TICKET_HELP}</p>
    <form class="form" data-form="ticket">
      <div class="form-row">
        <label class="field field--grow"><span>Purchase number</span>
          <input name="number" required maxlength="40" value="${esc(k.number)}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="From your ticket confirmation" ${ticket ? '' : 'autofocus'}></label>
        <label class="field field--qty"><span>Seats</span><input type="number" name="seats" min="1" max="20" value="${esc(k.seats)}" inputmode="numeric"></label>
      </div>
      <fieldset class="check-list"><legend>Matches it covers</legend>
        ${top.length ? top.map(box).join('') : '<p class="muted small">You haven’t RSVP’d to any matches yet. Pick them from the full list below.</p>'}
        <details class="check-more" ${top.length ? '' : 'open'}><summary>All matches</summary>${rest.map(box).join('')}</details>
      </fieldset>
      <label class="field"><span>Note (optional)</span><input name="notes" maxlength="200" value="${esc(k.notes)}" placeholder="e.g. Category 2, lower level"></label>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">${ticket ? 'Save changes' : 'Add purchase number'}</button>
        ${ticket ? '<button class="btn btn--ghost btn--danger" type="button" data-delete>Delete</button>' : ''}
      </div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const matches = [...form.querySelectorAll('[name=matchIds]:checked')].map((i) => Number(i.value));
          const data = { id: ticket?.id, number: form.number.value.trim(), seats: Number(form.seats.value) || 1, matches, notes: form.notes.value.trim() };
          await run(() => store.act('saveTicket', { ticket: data }), ticket ? 'Purchase number updated ✓' : 'Purchase number added ✓', {
            button: e.submitter || form.querySelector('[type=submit]'),
            close: true,
          });
        });
        sheet.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
          if (!confirm(`Delete purchase number ${ticket.number}?`)) return;
          await run(() => store.act('deleteTicket', { id: ticket.id }), 'Deleted', { button: e.currentTarget, busyLabel: 'Deleting…', close: true });
        });
      },
    },
  );
}

/** Your name (as the crew sees it) and an optional email. Renaming updates every row in the sheet. */
export function openProfileForm() {
  const me = sel.member(store.me);
  openSheet(
    `<h2 class="sheet-title">Edit profile</h2>
    <form class="form" data-form="profile">
      <label class="field"><span>Name</span>
        <input name="name" required maxlength="40" value="${esc(store.me)}" autocomplete="name" placeholder="e.g. Sam Rivera"></label>
      <p class="muted small field-help">Add your last name so people can tell who’s who as the crew grows. Your RSVPs, travel, plans and purchase numbers move with you.</p>
      <label class="field"><span>Email (optional)</span>
        <input name="email" type="email" maxlength="100" value="${esc(me.email || '')}" autocomplete="email" inputmode="email" placeholder="you@example.com"></label>
      <p class="muted small field-help">Shown on your crew page, so people can reach you about tickets and plans.</p>
      <div class="btn-row"><button class="btn btn--primary" type="submit">Save</button></div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = form.elements.name.value;
          const email = form.email.value.trim();
          const old = store.me;
          const ok = await run(() => store.updateProfile({ name, email }), 'Profile saved ✓', {
            button: e.submitter || form.querySelector('[type=submit]'),
            close: true,
          });
          // Viewing your own crew page? Follow the new name.
          if (ok && location.hash.startsWith('#/crew/') && same(decodeURIComponent(location.hash.slice(7)), old)) location.replace(`#/crew/${encodeURIComponent(store.me)}`);
        });
      },
    },
  );
}

/** Copy a purchase number (or several) to the clipboard. */
export async function copyText(text, okMsg = 'Copied ✓') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(okMsg);
}

/** Add or edit a place / plan in a city. */
export function openPlaceForm(city, place = null) {
  const p = place || { title: '', category: 'Food & Drink', date: '', time: '', link: '', notes: '' };
  openSheet(
    `<div class="sheet-band" style="${cityStyle(city)}">${esc(city)}</div>
    <h2 class="sheet-title">${place ? 'Edit plan' : 'Add a place or plan'}</h2>
    <p class="sheet-lede">A bar, a beach day, a watch party: anything the crew can join.</p>
    <form class="form" data-form="place">
      <label class="field"><span>What</span><input name="title" required maxlength="120" value="${esc(p.title)}" placeholder="e.g. Samba night in Lapa" autofocus></label>
      <fieldset class="cat-pick"><legend>Type</legend>
        ${PLACE_CATEGORIES.map((c) => `<label><input type="radio" name="category" value="${esc(c.key)}" ${p.category === c.key ? 'checked' : ''}><span>${c.icon} ${esc(c.key)}</span></label>`).join('')}
      </fieldset>
      <div class="form-row">
        <label class="field field--grow"><span>Date (optional)</span><input type="date" name="date" value="${esc(p.date)}"></label>
        <label class="field field--grow"><span>Time</span><input type="time" name="time" value="${esc(p.time)}"></label>
      </div>
      <label class="field"><span>Link (optional)</span><input type="url" name="link" value="${esc(p.link)}" placeholder="https://…"></label>
      <label class="field"><span>Details</span><textarea name="notes" maxlength="400" rows="2" placeholder="Meeting point, cost, who's driving…">${esc(p.notes)}</textarea></label>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">${place ? 'Save changes' : 'Add plan'}</button>
        ${place ? '<button class="btn btn--ghost btn--danger" type="button" data-delete>Delete</button>' : ''}
      </div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const d = formData(form);
          await run(() => store.act('savePlace', { place: { ...d, city, id: place?.id } }), place ? 'Plan updated ✓' : 'Plan added. You’re in ✓', {
            button: e.submitter || form.querySelector('[type=submit]'),
            close: true,
          });
        });
        sheet.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
          if (!confirm(`Delete “${place.title}”?`)) return;
          await run(() => store.act('deletePlace', { id: place.id }), 'Deleted', { button: e.currentTarget, busyLabel: 'Deleting…', close: true });
        });
      },
    },
  );
}

export const canEditPlace = (p) => same(p.addedBy, store.me);
