// Shared forms (bottom sheets): a travel leg, and a place/plan in a city.

import { store, sel } from '../store.js';
import { esc, LODGING, LANDING, PLACE_CATEGORIES, TOURNAMENT, cityStyle, same } from '../util.js';
import { openSheet, run, formData } from '../ui.js';

const opts = (list, current, blank = '') =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  list.map((v) => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('');

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Add or edit one travel leg (a stay in one city). */
export function openTripForm(trip = null, prefill = {}) {
  const t = trip || { city: '', arrival: '', departure: '', landing: '', lodging: '', lodgingName: '', address: '', notes: '', ...prefill };
  const cities = store.data.cities.map((c) => c.name);
  const min = addDays(TOURNAMENT.start, -14);
  const max = addDays(TOURNAMENT.end, 14);

  openSheet(
    `<h2 class="sheet-title">${trip ? 'Edit travel' : 'Add a city stay'}</h2>
    <p class="sheet-lede">One entry per city: when you land, when you leave, and where you sleep.</p>
    <form class="form" data-form="trip">
      <label class="field"><span>City</span>
        <select name="city" required>${opts(cities, t.city, 'Choose a host city')}</select>
      </label>
      <div class="form-row">
        <label class="field field--grow"><span>Arrive</span><input type="date" name="arrival" value="${esc(t.arrival)}" min="${min}" max="${max}" required></label>
        <label class="field field--grow"><span>Landing</span><select name="landing">${opts(LANDING, t.landing, '—')}</select></label>
      </div>
      <label class="field"><span>Leave</span><input type="date" name="departure" value="${esc(t.departure)}" min="${min}" max="${max}" required></label>
      <label class="field"><span>Where you're sleeping</span>
        <select name="lodging">${opts(LODGING, t.lodging, 'Not sure yet')}</select>
      </label>
      <div class="form-row">
        <label class="field field--grow"><span>Hotel / Airbnb name</span><input name="lodgingName" maxlength="120" value="${esc(t.lodgingName)}"></label>
        <label class="field field--grow"><span>Neighborhood</span><input name="address" maxlength="200" value="${esc(t.address)}" placeholder="e.g. Ipanema"></label>
      </div>
      <label class="field"><span>Flight info & notes</span>
        <textarea name="notes" maxlength="400" rows="2" placeholder="e.g. UA 129, lands 7:05am">${esc(t.notes)}</textarea>
      </label>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">${trip ? 'Save changes' : 'Add stay'}</button>
        ${trip ? '<button class="btn btn--ghost btn--danger" type="button" data-delete>Delete</button>' : ''}
      </div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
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
