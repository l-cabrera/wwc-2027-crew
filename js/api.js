// The data layer. Everything the app reads or writes goes through `api.call`.
// Two backends share one interface:
//   - live: the Google Apps Script web app attached to the spreadsheet
//   - demo: a fake backend in localStorage, seeded from a copy of the sheet
// To move off Google Sheets later (e.g. Supabase), write a third backend with
// the same `call(action, payload)` → snapshot contract. Nothing else changes.

import { CONFIG } from './config.js';
import { mutations } from './mutations.js';
import { SEED } from './data/seed.js';
import { DEMO_EXTRAS } from './data/demo-extras.js';
import { withFixtures } from './data/fixtures.js';
import { isLocked, now, progressOf } from './bracket.js';
import { demoResults, demoPlayoffs, demoBracket, demoKnockout, demoXI } from './demo-sim.js';

// Add ?demo to the address to try the app with sample data (stored in this browser only).
export const IS_DEMO = !CONFIG.API_URL || new URLSearchParams(location.search).has('demo');
export const DEMO_CODE = 'brasil27';
export const DEMO_PIN = '1234';

// Same cap as the sheet's script: past 100 people the crew moves to a real database.
const MAX_MEMBERS = 100;

// Error codes the backend uses, turned into words people understand.
const MESSAGES = {
  bad_code: 'That group code is not right.',
  bad_pin: 'That PIN is not right.',
  locked: `Too many wrong PINs. This name is locked for 15 minutes. Ask ${CONFIG.CONTACT_NAME} if you forgot it.`,
  pin_required: 'Set a PIN for your name first.',
  already_has_pin: 'This name already has a PIN. Enter it instead.',
  name_taken: 'That name is taken. Pick it from the list if it is you.',
  crew_full: `The crew is full (100 people). Ask ${CONFIG.CONTACT_NAME} about joining.`,
};
// These mean "your saved PIN doesn't work any more": the app asks for it again.
export const AUTH_ERRORS = ['bad_pin', 'locked', 'pin_required'];

export class ApiError extends Error {
  constructor(codeOrMessage) {
    super(MESSAGES[codeOrMessage] || codeOrMessage);
    this.code = MESSAGES[codeOrMessage] ? codeOrMessage : '';
    this.badCode = codeOrMessage === 'bad_code';
    this.authError = AUTH_ERRORS.includes(codeOrMessage);
  }
}

function liveBackend(url) {
  return {
    async call(action, payload) {
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          // text/plain keeps this a "simple" request, so no CORS preflight (Apps Script can't answer one).
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, ...payload }),
          redirect: 'follow',
        });
      } catch {
        throw new ApiError("Couldn't reach the spreadsheet. Check your connection.");
      }
      let body;
      try {
        body = await res.json();
      } catch {
        throw new ApiError('The spreadsheet sent back something unexpected. Is the Apps Script deployed?');
      }
      if (!body.ok) throw new ApiError(body.error);
      return body.data;
    },
  };
}

// Demo mode: a fake backend in localStorage that follows the same rules as Code.gs.
const DEMO_KEY = 'wwc-demo-db-v4';
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

function demoBackend() {
  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
      if (saved?.matches) return saved;
    } catch {}
    return structuredClone({
      members: DEMO_EXTRAS.members.map((m) => ({ ...m, pin: DEMO_PIN, photo: '' })),
      matches: SEED.matches,
      cities: SEED.cities,
      rsvps: [...SEED.rsvps, ...DEMO_EXTRAS.rsvps],
      trips: DEMO_EXTRAS.trips,
      places: DEMO_EXTRAS.places,
      tickets: DEMO_EXTRAS.tickets,
      extras: demoEntries(),
      photoData: {},
    });
  };
  // Sample brackets and XIs for a few of the demo crew.
  function demoEntries() {
    const matches = withFixtures(SEED).matches;
    return ['Ana', 'Marcus', 'Priya', 'Jo', 'Sam'].flatMap((name, i) => [
      { member: name, kind: 'bracket', data: demoBracket(name, matches) },
      ...(i < 4 ? [{ member: name, kind: 'xi', data: demoXI(name) }] : []),
    ]).map((x) => ({ ...x, progress: progressOf(x.kind, x.data, matches, []) }));
  }
  // Results "so far": made up for every match that has kicked off (see ?now=… in bracket.js).
  const withResults = (db) => {
    const matches = withFixtures(db).matches;
    db.playoffs = demoPlayoffs(now());
    db.results = demoResults(matches, now());
    for (const name of ['Ana', 'Marcus', 'Priya']) {
      if (db.extras.some((x) => x.member === name && x.kind === 'knockout')) continue;
      const data = demoKnockout(name, db.results);
      if (data) db.extras.push({ member: name, kind: 'knockout', data, progress: progressOf('knockout', data, matches, db.results) });
    }
    return db;
  };
  const save = (db) => localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  // What the app sees: never the PINs or the photo data.
  // Brackets stay hidden (only how far along people are) until they lock, except your own.
  const snapshot = (db, viewer = '') => {
    const { photoData, ...rest } = db;
    const matches = withFixtures(db).matches;
    const extras = (db.extras || []).map((x) =>
      x.kind === 'xi' || same(x.member, viewer) || isLocked(x.kind, matches) ? x : { member: x.member, kind: x.kind, progress: x.progress },
    );
    const squad = db.members.find((m) => same(m.name, viewer))?.squad || [];
    return { ...rest, extras, squad, members: db.members.map(({ pin, squad, ...m }) => ({ ...m, hasPin: !!pin })), at: new Date().toISOString() };
  };
  const pinCheck = (db, member, pin) => {
    const m = db.members.find((x) => same(x.name, member));
    if (!m?.pin) throw new ApiError('pin_required');
    if (String(pin || '') !== m.pin) throw new ApiError('bad_pin');
  };
  const validPin = (pin) => {
    if (!/^\d{4}$/.test(String(pin || ''))) throw new ApiError('Pick a 4-digit PIN.');
    return String(pin);
  };

  return {
    async call(action, { code, member, pin, ...payload }) {
      // Feel like a network. Add &slow to the address to feel like the real sheet (~2s).
      await new Promise((r) => setTimeout(r, new URLSearchParams(location.search).has('slow') ? 2000 : 250));
      if (String(code).trim().toLowerCase() !== DEMO_CODE) throw new ApiError('bad_code');
      const db = withResults(load());
      if (action === 'bootstrap') {
        const me = db.members.find((x) => same(x.name, member));
        return snapshot(db, me?.pin && String(pin || '') === me.pin ? member : '');
      }
      if (action === 'photos') {
        const want = (payload.names || []).map((n) => n.toLowerCase());
        return { photos: Object.entries(db.photoData).filter(([k]) => want.includes(k)).map(([, p]) => p) };
      }
      if (!member) throw new ApiError('Pick your name first.');

      if (action === 'checkPin') pinCheck(db, member, pin);
      else if (action === 'claimPin') {
        const m = db.members.find((x) => same(x.name, member));
        if (m?.pin) throw new ApiError('already_has_pin');
        if (m) m.pin = validPin(pin);
        else if (db.members.length >= MAX_MEMBERS) throw new ApiError('crew_full');
        else db.members.push({ name: member, color: '', pin: validPin(pin), photo: '' });
      } else if (action === 'addMember') {
        const taken = db.members.some((x) => same(x.name, member)) || db.rsvps.some((r) => same(r.member, member)) || db.trips.some((t) => same(t.member, member));
        if (taken) throw new ApiError('name_taken');
        if (db.members.length >= MAX_MEMBERS) throw new ApiError('crew_full');
        db.members.push({ name: member, color: payload.color || '', pin: validPin(pin), photo: '' });
      } else {
        pinCheck(db, member, pin);
        const fn = mutations[action];
        if (!fn) throw new ApiError('Unknown action: ' + action);
        try {
          fn(db, structuredClone(payload), member);
        } catch (e) {
          throw new ApiError(e.message);
        }
        if (action === 'updateProfile') {
          const p = db.photoData[member.toLowerCase()];
          if (p) {
            delete db.photoData[member.toLowerCase()];
            p.name = payload.name.trim();
            db.photoData[p.name.toLowerCase()] = p;
          }
        }
        if (action === 'setPhoto') {
          if (payload.photo) db.photoData[member.toLowerCase()] = { name: member, v: payload.v, url: payload.photo };
          else delete db.photoData[member.toLowerCase()];
        }
      }
      delete db.results;
      delete db.playoffs;
      save(db);
      return snapshot(withResults(db), member);
    },
    reset() {
      localStorage.removeItem(DEMO_KEY);
    },
  };
}

export const api = IS_DEMO ? demoBackend() : liveBackend(CONFIG.API_URL);
export const STORAGE_PREFIX = IS_DEMO ? 'wwc-demo-' : 'wwc-';
