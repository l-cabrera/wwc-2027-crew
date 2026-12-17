// App state: who you are, the latest snapshot of the sheet, and the write path.

import { api, STORAGE_PREFIX, IS_DEMO } from './api.js';
import { CONFIG } from './config.js';
import { syncPhotos, rememberPhoto, renamePhoto } from './photos.js';
import { mutations, cleanName } from './mutations.js';
import { withFixtures } from './data/fixtures.js';
import { applyPlayoffs } from './teams.js';
import { refreshEspn, espnResults, espnPlayoffs, mergeResults } from './espn.js';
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

// Older copies of the sheet's script don't send purchase numbers yet.
// Results: ESPN's (fetched by each phone, see espn.js) with anything typed in the sheet on top.
// The sheet's own rows are kept apart so a cached copy can be merged again later.
// Play-off winners are applied first, so every view shows the team in place of "AUT/SLV".
const normalize = (data) => {
  const sheetResults = data.sheetResults || data.results || [];
  const sheetPlayoffs = data.sheetPlayoffs || data.playoffs || {};
  const fixed = withFixtures(data);
  const playoffs = { ...(IS_DEMO ? {} : espnPlayoffs()), ...sheetPlayoffs };
  applyPlayoffs(playoffs);
  const results = IS_DEMO ? sheetResults : mergeResults(sheetResults, espnResults(fixed.matches));
  return { tickets: [], extras: [], ...fixed, sheetResults, sheetPlayoffs, results, playoffs };
};

// ---- Squad view ----
// With a squad and "My squad" picked, the app shows only your squad's RSVPs, travel,
// purchase numbers and plans (plus your own, and whoever's crew page is open).
// The full snapshot stays in store.full; store.data is this filtered view of it.
const SQUAD_VIEW_KEY = STORAGE_PREFIX + 'squad-view';
const lower = (s) => String(s || '').trim().toLowerCase();
const openPerson = () => (location.hash.startsWith('#/crew/') ? decodeURIComponent(location.hash.slice(7)) : '');
let projected = { key: null, data: null };

function project(full) {
  if (!full || !store.squadOn) return full;
  const keep = new Set([...store.squad, store.me, openPerson()].filter(Boolean).map(lower));
  const key = [full, [...keep].join('|')];
  if (projected.key && projected.key[0] === key[0] && projected.key[1] === key[1]) return projected.data;
  const ok = (n) => keep.has(lower(n));
  const data = {
    ...full,
    rsvps: full.rsvps.filter((r) => ok(r.member)),
    trips: full.trips.filter((t) => ok(t.member)),
    tickets: (full.tickets || []).filter((t) => ok(t.member)),
    places: (full.places || []).filter((p) => ok(p.addedBy) || (p.going || []).some(ok)),
  };
  projected = { key, data };
  return data;
}

const listeners = new Set();
let pending = 0;

export const store = {
  // { code, member, pin }. `member` without `pin` means "picked a name, still needs the PIN".
  session: { code: '', member: '', pin: '', ...(read(SESSION_KEY) || {}) },
  _full: null,
  /** What the screens show: everything, or just your squad's (see project()). */
  get data() {
    return project(this._full);
  },
  set data(v) {
    this._full = v;
  },
  /** Everything, whatever the squad view. */
  get full() {
    return this._full;
  },
  /** The names in your squad (only you see it). */
  get squad() {
    return this._full?.squad || [];
  },
  squadView: localStorage.getItem(SQUAD_VIEW_KEY) === 'all' ? 'all' : 'squad',
  /** True when the screens are showing just your squad. */
  get squadOn() {
    return this.squad.length > 0 && this.squadView !== 'all';
  },
  setSquadView(v) {
    this.squadView = v === 'all' ? 'all' : 'squad';
    localStorage.setItem(SQUAD_VIEW_KEY, this.squadView);
    this.emit();
  },
  inSquad(name) {
    return this.squad.some((n) => same(n, name));
  },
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

  /** Signed in all the way: group code, a name, and that name's PIN. */
  get ready() {
    return !!(this.session.code && this.data && this.session.member && this.session.pin);
  },

  saveSession(patch) {
    this.session = { ...this.session, ...patch };
    write(SESSION_KEY, this.session);
  },

  /** Restore the cached snapshot so the app opens instantly, then refresh. */
  init() {
    if (this.session.code) this._full = read(CACHE_KEY);
    if (this._full) this._full = normalize(this._full);
    if (this.data) syncPhotos(this.data.members, this.session.code).then((changed) => changed && this.emit());
    this.syncEspn();
  },

  /** Pulls new results from ESPN (only on play-off and match days) and re-merges them. */
  syncEspn() {
    if (IS_DEMO) return;
    refreshEspn().then((changed) => {
      if (changed && this._full) {
        this._full = normalize(this._full);
        this.emit();
      }
    });
  },

  setData(data) {
    data = normalize(data);
    this._full = data;
    write(CACHE_KEY, data);
    this.emit();
    syncPhotos(data.members, this.session.code).then((changed) => changed && this.emit());
    this.syncEspn();
  },

  /** Upload (or with '' remove) your photo. Shows right away; rolls back if the sheet says no. */
  async setPhoto(url) {
    const v = url ? newId().slice(1, 13) : '';
    const prev = sel.member(this.me);
    rememberPhoto(this.me, v, url);
    try {
      await this.act('setPhoto', { photo: url, v });
    } catch (e) {
      // put the old one back (it is still cached under its own version unless we overwrote it)
      if (!prev.photo) rememberPhoto(this.me, '', '');
      throw e;
    }
  },

  /** Rename yourself (everywhere in the sheet) and set your optional email. */
  async updateProfile({ name, email }) {
    const old = this.me;
    name = cleanName(name); // throws on a bad name before anything changes
    const p = this.act('updateProfile', { name, email }); // sends as the old name, then shows the new one
    const renamed = name !== old;
    if (renamed) {
      renamePhoto(old, name);
      this.saveSession({ member: name });
      this.emit();
    }
    try {
      await p;
    } catch (e) {
      if (renamed) {
        renamePhoto(name, old);
        this.saveSession({ member: old });
        this.emit();
      }
      throw e;
    }
  },

  async login(code) {
    const data = await api.call('bootstrap', { code });
    this.saveSession({ code, member: '', pin: '' });
    this.setData(data);
  },

  /** Step 1 of signing in as someone: pick the name (the PIN comes next). */
  selectMember(name) {
    this.saveSession({ member: name.trim(), pin: '' });
    this.emit();
  },

  /** Step 2: the PIN. Checks it, or sets it if this name has none yet. */
  async enterPin(pin) {
    const m = sel.member(this.me);
    try {
      const data = await api.call(m.hasPin ? 'checkPin' : 'claimPin', { code: this.session.code, member: this.me, pin });
      this.saveSession({ pin });
      this.setData(data);
    } catch (e) {
      // The sheet's script is older than PINs: let people in until it is redeployed.
      if (!/^Unknown action/.test(e.message)) throw e;
      this.saveSession({ pin });
      this.emit();
    }
  },

  /** A new person: name, color and PIN in one go. */
  async createMember(name, color, pin) {
    const data = await api.call('addMember', { code: this.session.code, member: name, pin, color });
    this.saveSession({ member: name, pin });
    this.setData(data);
  },

  switchMember() {
    this.saveSession({ member: '', pin: '' });
    this.emit();
  },

  signOut() {
    this.session = { code: '', member: '', pin: '' };
    this._full = null;
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(CACHE_KEY);
    this.emit();
  },

  async refresh() {
    if (!this.session.code || pending > 0) return;
    this.syncing = true;
    this.emit();
    try {
      // Signed in: send the PIN too, so the sheet includes your own not-yet-revealed bracket picks.
      const who = this.ready ? { member: this.me, pin: this.session.pin } : {};
      const data = await api.call('bootstrap', { code: this.session.code, ...who });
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
    if (action === 'saveTicket' && !payload.ticket.id) payload.ticket.id = newId();

    const before = this._full;
    const draft = structuredClone(before);
    mutations[action](draft, structuredClone(payload), this.me); // throws on invalid input
    this._full = draft;
    pending++;
    this.emit();
    try {
      const data = await api.call(action, { code: this.session.code, member: this.me, pin: this.session.pin, ...payload });
      pending--;
      if (pending === 0) this.setData(data);
    } catch (e) {
      pending--;
      this._full = before;
      if (e.authError) this.saveSession({ pin: '' }); // PIN changed or reset: ask for it again
      if (/^Unknown action/.test(e.message)) e.message = `This can’t be saved until the sheet is updated. Let ${CONFIG.CONTACT_NAME} know (tap ? at the top).`;
      if (e.badCode) return this.signOut();
      this.emit();
      throw e;
    }
  },
};

// ---------------------------------------------------------------------------
// Selectors — derived views of the snapshot
// ---------------------------------------------------------------------------

export const sel = {
  /** Everyone in the crew, or with the squad view on, your squad and you. */
  people: () => (store.squadOn ? store.data.members.filter((m) => same(m.name, store.me) || store.inSquad(m.name)) : store.data.members),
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
  ticketsOf: (name) => store.data.tickets.filter((t) => same(t.member, name)),
  ticketsFor: (matchId) => store.data.tickets.filter((t) => t.matches.includes(Number(matchId))),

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
