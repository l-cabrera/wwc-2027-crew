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

// Add ?demo to the address to try the app with sample data (stored in this browser only).
export const IS_DEMO = !CONFIG.API_URL || new URLSearchParams(location.search).has('demo');
export const DEMO_CODE = 'brasil27';

export class ApiError extends Error {
  constructor(message, { badCode = false } = {}) {
    super(message);
    this.badCode = badCode;
  }
}

function liveBackend(url) {
  return {
    async call(action, { code, member, ...payload }) {
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          // text/plain keeps this a "simple" request, so no CORS preflight (Apps Script can't answer one).
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, code, member, ...payload }),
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
      if (!body.ok) throw new ApiError(body.error === 'bad_code' ? 'That group code is not right.' : body.error, { badCode: body.error === 'bad_code' });
      return body.data;
    },
  };
}

const DEMO_KEY = 'wwc-demo-db-v1';

function demoBackend() {
  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
      if (saved?.matches) return saved;
    } catch {}
    return structuredClone({
      members: DEMO_EXTRAS.members,
      matches: SEED.matches,
      cities: SEED.cities,
      rsvps: [...SEED.rsvps, ...DEMO_EXTRAS.rsvps],
      trips: DEMO_EXTRAS.trips,
      places: DEMO_EXTRAS.places,
    });
  };
  return {
    async call(action, { code, member, ...payload }) {
      // Feel like a network. Add &slow to the address to feel like the real sheet (~2s).
      await new Promise((r) => setTimeout(r, new URLSearchParams(location.search).has('slow') ? 2000 : 250));
      if (String(code).trim().toLowerCase() !== DEMO_CODE) throw new ApiError('That group code is not right.', { badCode: true });
      const db = load();
      if (action !== 'bootstrap') {
        const fn = mutations[action];
        if (!fn) throw new ApiError('Unknown action: ' + action);
        if (!member) throw new ApiError('Pick your name first.');
        try {
          fn(db, structuredClone(payload), member);
        } catch (e) {
          throw new ApiError(e.message);
        }
        localStorage.setItem(DEMO_KEY, JSON.stringify(db));
      }
      return { ...db, at: new Date().toISOString() };
    },
    reset() {
      localStorage.removeItem(DEMO_KEY);
    },
  };
}

export const api = IS_DEMO ? demoBackend() : liveBackend(CONFIG.API_URL);
export const STORAGE_PREFIX = IS_DEMO ? 'wwc-demo-' : 'wwc-';
