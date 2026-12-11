// The write operations, applied to an in-memory snapshot.
// Used twice: by the demo backend (as "the server") and by the live app for
// instant (optimistic) updates before the Google Sheet confirms.
// Rules here mirror apps-script/Code.gs.

import { same, newId } from './util.js';

function ensureMember(db, name, color = '') {
  if (!db.members.some((m) => same(m.name, name))) db.members.push({ name, color, photo: '' });
}

export const mutations = {
  /** `v` is a short version id; the photo data itself travels separately. */
  setPhoto(db, { photo, v }, actor) {
    ensureMember(db, actor);
    db.members.find((m) => same(m.name, actor)).photo = photo ? v : '';
  },

  setRsvp(db, { match, status, qty, notes }, actor) {
    match = Number(match);
    const i = db.rsvps.findIndex((r) => same(r.member, actor) && r.match === match);
    if (!status) {
      if (i >= 0) db.rsvps.splice(i, 1);
      return;
    }
    const row = { member: actor, match, status, qty: Math.max(1, Math.min(20, Number(qty) || 1)), notes: notes || '' };
    if (i >= 0) db.rsvps[i] = row;
    else db.rsvps.push(row);
    ensureMember(db, actor);
  },

  saveTrip(db, { trip }, actor) {
    if (!trip.city) throw new Error('Pick a city.');
    if (trip.arrival && trip.departure && trip.departure < trip.arrival) throw new Error('Departure is before arrival.');
    const id = trip.id || newId();
    const row = { ...trip, id, member: actor };
    const i = db.trips.findIndex((t) => t.id === id);
    if (i >= 0) {
      if (!same(db.trips[i].member, actor)) throw new Error('You can only edit your own travel.');
      db.trips[i] = row;
    } else db.trips.push(row);
    ensureMember(db, actor);
  },

  deleteTrip(db, { id }, actor) {
    const i = db.trips.findIndex((t) => t.id === id);
    if (i < 0) return;
    if (!same(db.trips[i].member, actor)) throw new Error('You can only delete your own travel.');
    db.trips.splice(i, 1);
  },

  savePlace(db, { place }, actor) {
    if (!place.title || !place.city) throw new Error('A plan needs a city and a title.');
    const id = place.id || newId();
    const i = db.places.findIndex((p) => p.id === id);
    if (i >= 0) {
      if (!same(db.places[i].addedBy, actor)) throw new Error('Only the person who added a plan can edit it.');
      db.places[i] = { ...db.places[i], ...place, id };
    } else {
      db.places.push({ category: 'Other', date: '', time: '', link: '', notes: '', ...place, id, addedBy: actor, going: [actor] });
    }
  },

  togglePlaceJoin(db, { id, join }, actor) {
    const p = db.places.find((x) => x.id === id);
    if (!p) throw new Error('That plan no longer exists.');
    p.going = p.going.filter((n) => !same(n, actor));
    if (join) p.going.push(actor);
  },

  deletePlace(db, { id }, actor) {
    const i = db.places.findIndex((p) => p.id === id);
    if (i < 0) return;
    if (!same(db.places[i].addedBy, actor)) throw new Error('Only the person who added a plan can delete it.');
    db.places.splice(i, 1);
  },
};
