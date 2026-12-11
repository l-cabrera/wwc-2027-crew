// App state: who you are, the latest snapshot of the sheet, and the write path.

import { api, STORAGE_PREFIX } from './api.js';
import { mutations } from './mutations.js';
import { newId, same, isAttending, rangesOverlap, inRange } from './util.js';

const SESSION_KEY = STORAGE_PREFIX + 'session-v1';
const CACHE_KEY = STORAGE_PREFIX + 'cache-v1';

const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const listeners = new Set();
let pending = 0;

export const store = {
  session: read(SESSION_KEY) || { code: '', member: '' },
  data: null,
  syncing: false,
  lastError: '',

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  emit() {
    listeners.forEach((fn) => fn());
  },

  /** True while a change is on its way to the sheet. */
  get saving() {
    return pending > 0;
  },

  get me() {
    return this.session.member;
  },

  /** Restore the cached snapshot so the app opens instantly, then refresh. */
  init() {
    if (this.session.code) this.data = read(CACHE_KEY);
  },

  setData(data) {
    this.data = data;
    write(CACHE_KEY, data);
    this.emit();
  },

  async login(code) {
    const data = await api.call('bootstrap', { code });
    this.session = { code, member: '' };
    write(SESSION_KEY, this.session);
    this.setData(data);
  },

  async chooseMember(name, color) {
    name = name.trim();
    this.session = { ...this.session, member: name };
    write(SESSION_KEY, this.session);
    if (!this.data.members.some((m) => same(m.name, name))) await this.act('addMember', { color });
    else this.emit();
  },

  switchMember() {
    this.session = { ...this.session, member: '' };
    write(SESSION_KEY, this.session);
    this.emit();
  },

  signOut() {
    this.session = { code: '', member: '' };
    this.data = null;
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(CACHE_KEY);
    this.emit();
  },

  async refresh() {
    if (!this.session.code || pending > 0) return;
    this.syncing = true;
    this.emit();
    try {
      const data = await api.call('bootstrap', { code: this.session.code });
      if (pending === 0) this.setData(data);
      this.lastError = '';
    } catch (e) {
      this.lastError = e.message;
      if (e.badCode) this.signOut();
    } finally {
      this.syncing = false;
      this.emit();
    }
  },

  /**
   * Run a write. The change shows up immediately; if the sheet rejects it,
   * it is rolled back and the error is thrown to the caller.
   */
  async act(action, payload = {}) {
    payload = structuredClone(payload);
    if (action === 'saveTrip' && !payload.trip.id) payload.trip.id = newId();
    if (action === 'savePlace' && !payload.place.id) payload.place.id = newId();

    const before = this.data;
    const draft = structuredClone(before);
    mutations[action](draft, structuredClone(payload), this.me); // throws on invalid input
    this.data = draft;
    pending++;
    this.emit();
    try {
      const data = await api.call(action, { code: this.session.code, member: this.me, ...payload });
      pending--;
      if (pending === 0) this.setData(data);
    } catch (e) {
      pending--;
      this.data = before;
      this.emit();
      throw e;
    }
  },
};

// ---------------------------------------------------------------------------
// Selectors — derived views of the snapshot
// ---------------------------------------------------------------------------

export const sel = {
  member: (name) => store.data.members.find((m) => same(m.name, name)) || { name, color: '' },
  match: (id) => store.data.matches.find((m) => m.id === Number(id)),
  city: (name) => store.data.cities.find((c) => c.name === name),
  rsvpsFor: (matchId) => store.data.rsvps.filter((r) => r.match === Number(matchId)),
  myRsvp: (matchId) => store.data.rsvps.find((r) => r.match === Number(matchId) && same(r.member, store.me)),
  myRsvps: () => store.data.rsvps.filter((r) => same(r.member, store.me)),
  tripsOf: (name) => store.data.trips.filter((t) => same(t.member, name)),
  tripsIn: (city) => store.data.trips.filter((t) => t.city === city),
  matchesIn: (city) => store.data.matches.filter((m) => m.city === city),
  placesIn: (city) => store.data.places.filter((p) => p.city === city),

  /**
   * Everyone (except `except`) who will be in `city` at some point between
   * `from` and `to`: from logged travel, or from going to a match there.
   * Returns [{ name, from, to, via: 'trip' | 'match' }].
   */
  inTown(city, from, to, except = '') {
    const out = new Map();
    for (const t of sel.tripsIn(city)) {
      if (same(t.member, except)) continue;
      if (rangesOverlap(t.arrival, t.departure, from, to)) out.set(t.member.toLowerCase(), { name: t.member, from: t.arrival, to: t.departure, via: 'trip' });
    }
    for (const r of store.data.rsvps) {
      if (same(r.member, except) || !isAttending(r.status) || out.has(r.member.toLowerCase())) continue;
      const m = sel.match(r.match);
      if (m && m.city === city && inRange(m.date, from, to)) out.set(r.member.toLowerCase(), { name: r.member, from: m.date, to: m.date, via: 'match' });
    }
    return [...out.values()];
  },
};
