// App shell: routing, rendering, event wiring, background refresh.

import { store } from './store.js';
import { api, IS_DEMO } from './api.js';
import { CONFIG } from './config.js';
import { esc } from './util.js';
import { avatar, openSheet, closeSheet, sheetIsOpen, toast } from './ui.js';
import * as join from './views/join.js';
import * as matches from './views/matches.js';
import * as trip from './views/trip.js';
import * as cities from './views/cities.js';
import * as city from './views/city.js';

const ROUTES = { matches, trip, cities, city };

const shellActions = {
  openMenu() {
    openSheet(`<h2 class="sheet-title">Hi, ${esc(store.me)}</h2>
      <div class="menu">
        <button class="menu__item" data-act="refreshNow">↻ Refresh from the sheet</button>
        <button class="menu__item" data-act="switchMember">👤 I'm not ${esc(store.me)}</button>
        ${IS_DEMO ? '<button class="menu__item" data-act="resetDemo">🧹 Reset demo data</button>' : ''}
        <button class="menu__item menu__item--danger" data-act="signOutAll">Sign out of the group</button>
      </div>
      <p class="muted small">${IS_DEMO ? 'Demo mode: changes stay in this browser.' : 'Everything you save goes straight into the group spreadsheet.'}
      ${store.data?.at ? `<br>Last synced ${new Date(store.data.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}</p>`);
  },
  async refreshNow() {
    closeSheet();
    await store.refresh();
    toast(store.lastError || 'Up to date ✓', store.lastError ? 'err' : 'ok');
  },
  switchMember() {
    closeSheet();
    store.switchMember();
  },
  signOutAll() {
    closeSheet();
    store.signOut();
  },
  async resetDemo() {
    api.reset();
    closeSheet();
    await store.refresh();
    toast('Demo data reset');
  },
};

const ACTIONS = Object.assign({}, join.actions, matches.actions, trip.actions, cities.actions, city.actions, shellActions);

function currentRoute() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  return ROUTES[name] ? { name, arg: decodeURIComponent(arg || '') } : { name: 'matches', arg: '' };
}

const $ = (s) => document.querySelector(s);
let lastRouteKey = '';

function render() {
  const view = $('#view');
  const signedIn = store.session.code && store.data;
  const ready = signedIn && store.me;

  document.body.dataset.screen = ready ? 'app' : 'join';
  $('#demo-flag').hidden = !IS_DEMO;

  if (store.session.code && !store.data) {
    view.innerHTML = `<div class="loading"><div class="loading__ball">⚽</div><p>Loading the crew…</p></div>`;
    return;
  }
  if (!ready) {
    // Don't wipe the join screen while someone is typing in it.
    const key = store.session.code ? 'join-name' : 'join-code';
    if (lastRouteKey !== key) view.innerHTML = join.render();
    lastRouteKey = key;
    return;
  }

  const r = currentRoute();
  const key = `${r.name}/${r.arg}`;
  view.innerHTML = ROUTES[r.name].render(r.arg);
  if (key !== lastRouteKey) window.scrollTo(0, 0);
  lastRouteKey = key;

  const tab = r.name === 'city' ? 'cities' : r.name;
  document.querySelectorAll('.tabbar a, .topnav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  $('#me-btn').innerHTML = avatar(store.me, { ring: true });
  $('#sync').classList.toggle('on', store.syncing || store.saving);
  $('#sync').classList.toggle('sync--saving', store.saving);
}

// ---- Event delegation: data-act (click), data-submit, data-input, data-change ----
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !ACTIONS[el.dataset.act]) return;
  e.preventDefault();
  ACTIONS[el.dataset.act](el, e);
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-submit]');
  if (!form) return;
  e.preventDefault();
  ACTIONS[form.dataset.submit]?.(form, e);
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el) ACTIONS[el.dataset.input]?.(el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) ACTIONS[el.dataset.change]?.(el, e);
});

window.addEventListener('hashchange', () => {
  closeSheet();
  render();
});

// ---- Background refresh: on an interval while visible, and when you come back to the tab ----
setInterval(() => {
  if (document.visibilityState === 'visible' && !sheetIsOpen()) store.refresh();
}, CONFIG.REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') store.refresh();
});

// ---- Boot ----
document.querySelectorAll('[data-crew-name]').forEach((el) => (el.textContent = CONFIG.CREW_NAME));
store.subscribe(render);
store.init();
render();
if (store.session.code) store.refresh();
