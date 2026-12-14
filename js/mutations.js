// The write operations, applied to an in-memory snapshot.
// Used twice: by the demo backend (as "the server") and by the live app for
// instant (optimistic) updates before the Google Sheet confirms.
// Rules here mirror apps-script/Code.gs.

import { same, newId } from './util.js';

const cleanTicketNumber = (s) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** A display name: one line, no commas (the sheet keeps lists of names comma-separated). */
export function cleanName(s) {
  const name = String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Enter your name.');
  if (name.length > 40) throw new Error('Keep your name under 40 characters.');
  if (name.includes(',')) throw new Error('Names can’t have commas.');
  if (/^[=+\-@']/.test(name)) throw new Error('Start your name with a letter.');
  return name;
}

export function cleanEmail(s) {
  const email = String(s ?? '').trim();
  if (email && (email.length > 100 || !EMAIL_RE.test(email))) throw new Error('That email doesn’t look right.');
  return email;
}

/** Every place a member's name is stored, besides the member list itself. */
function namesIn(db) {
  return [
    ...db.rsvps.map((r) => r.member),
    ...db.trips.map((t) => t.member),
    ...(db.places || []).flatMap((p) => [p.addedBy, ...(p.going || [])]),
    ...(db.tickets || []).map((k) => k.member),
  ];
}

function ensureMember(db, name, color = '') {
  if (!db.members.some((m) => same(m.name, name))) db.members.push({ name, color, photo: '' });
}

export const mutations = {
  /** Change your name (everywhere it appears) and your optional email. */
  updateProfile(db, { name, email }, actor) {
    name = cleanName(name);
    email = cleanEmail(email);
    if (!same(name, actor)) {
      const taken = db.members.some((m) => same(m.name, name)) || namesIn(db).some((n) => same(n, name));
      if (taken) throw new Error('Someone in the crew already goes by that name.');
    }
    ensureMember(db, actor);
    const swap = (n) => (same(n, actor) ? name : n);
    const me = db.members.find((m) => same(m.name, actor));
    me.name = name;
    me.email = email;
    db.rsvps.forEach((r) => (r.member = swap(r.member)));
    db.trips.forEach((t) => (t.member = swap(t.member)));
    (db.places || []).forEach((p) => {
      p.addedBy = swap(p.addedBy);
      p.going = (p.going || []).map(swap);
    });
    (db.tickets || []).forEach((k) => (k.member = swap(k.member)));
  },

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
    const row = { ...trip, id, member: actor, plan: trip.plan === 'Planning' ? 'Planning' : 'Booked' };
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

  /** A ticket purchase number, so crew buying the same matches can try to sit together. */
  saveTicket(db, { ticket }, actor) {
    db.tickets ||= [];
    const number = cleanTicketNumber(ticket.number);
    if (!number) throw new Error('Enter the purchase number.');
    const id = ticket.id || newId();
    const row = {
      id,
      member: actor,
      number,
      seats: Math.max(1, Math.min(20, Math.round(Number(ticket.seats)) || 1)),
      matches: [...new Set((ticket.matches || []).map(Number).filter((n) => n > 0 && n < 1000))].sort((a, b) => a - b),
      notes: String(ticket.notes ?? '').trim().slice(0, 200),
    };
    const i = db.tickets.findIndex((t) => t.id === id);
    if (i >= 0) {
      if (!same(db.tickets[i].member, actor)) throw new Error('You can only edit your own purchase numbers.');
      db.tickets[i] = row;
    } else db.tickets.push(row);
    ensureMember(db, actor);
  },

  deleteTicket(db, { id }, actor) {
    db.tickets ||= [];
    const i = db.tickets.findIndex((t) => t.id === id);
    if (i < 0) return;
    if (!same(db.tickets[i].member, actor)) throw new Error('You can only delete your own purchase numbers.');
    db.tickets.splice(i, 1);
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
