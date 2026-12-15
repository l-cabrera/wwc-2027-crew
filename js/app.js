// App shell: routing, rendering, event wiring, background refresh.

import { store, sel } from './store.js';
import { api, IS_DEMO } from './api.js';
import { CONFIG } from './config.js';
import { esc } from './util.js';
import { avatar, openSheet, closeSheet, sheetIsOpen, toast, run } from './ui.js';
import { squareThumb } from './photos.js';
import * as join from './views/join.js';
import * as matches from './views/matches.js';
import * as trip from './views/trip.js';
import * as cities from './views/cities.js';
import * as city from './views/city.js';
import * as crew from './views/crew.js';
import { mountFrozenHeader } from './views/schedule.js';
import { openProfileForm, copyText } from './views/forms.js';

const ROUTES = { matches, trip, cities, city, crew };

const shellActions = {
  openMenu() {
    const hasPhoto = !!sel.member(store.me).photo;
    openSheet(`<div class="me-head">
        <label class="me-photo" title="Change your photo">
          ${avatar(store.me, { size: 'xl' })}
          <span class="me-photo__edit" aria-hidden="true">📷</span>
          <input type="file" accept="image/*" data-change="pickPhoto" hidden>
        </label>
        <div>
          <h2 class="sheet-title">Hi, ${esc(store.me)}</h2>
          ${sel.member(store.me).email ? `<p class="muted small me-email">${esc(sel.member(store.me).email)}</p>` : ''}
          <div class="me-head__actions">
            <label class="btn btn--sm">${hasPhoto ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" data-change="pickPhoto" hidden></label>
            ${hasPhoto ? '<button class="link-btn" data-act="removePhoto">Remove</button>' : ''}
          </div>
        </div>
      </div>
      <div class="menu">
        <button class="menu__item" data-act="editProfile">✏️ Edit name &amp; email</button>
        <button class="menu__item" data-act="refreshNow">↻ Refresh from the sheet</button>
        <button class="menu__item" data-act="switchMember">👤 I'm not ${esc(store.me)}</button>
        ${IS_DEMO ? '<button class="menu__item" data-act="resetDemo">🧹 Reset demo data</button>' : ''}
        <button class="menu__item menu__item--danger" data-act="signOutAll">Sign out of the group</button>
      </div>
      <p class="muted small">${IS_DEMO ? 'Demo mode: changes stay in this browser.' : 'Everything you save goes straight into the group spreadsheet.'}
      ${store.data?.at ? `<br>Last synced ${new Date(store.data.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}</p>`);
  },
  async pickPhoto(input) {
    const file = input.files?.[0];
    if (!file) return;
    const label = input.closest('.sheet')?.querySelector('.me-head__actions .btn');
    let url;
    try {
      url = await squareThumb(file);
    } catch (e) {
      return toast(e.message, 'err');
    }
    if (await run(() => store.setPhoto(url), 'Photo saved ✓', { button: label, busyLabel: 'Uploading…' })) shellActions.openMenu();
  },
  async removePhoto(el) {
    if (await run(() => store.setPhoto(''), 'Photo removed', { button: el, busyLabel: 'Removing…' })) shellActions.openMenu();
  },
  /** "?" in the top bar: how to reach LC with a question, an idea or a bug. */
  openHelp() {
    const name = esc(CONFIG.CONTACT_NAME);
    const email = CONFIG.CONTACT_EMAIL.join('@');
    const who = store.me ? `\n\n— ${store.me}` : '';
    const mail = (subject, body = '') =>
      `mailto:${email}?subject=${encodeURIComponent(`Brasil 27 app: ${subject}`)}&body=${encodeURIComponent(body + who)}`;
    const bug = 'What happened:\n\nWhat I expected:\n\nWhere in the app (tab / screen):\n\nPhone and browser:';
    openSheet(`<h2 class="sheet-title">Questions? Ideas?</h2>
      <p class="sheet-lede">If you have a question, a feature request or found a bug, send ${name} a message.</p>
      <div class="menu">
        <a class="menu__item" href="${mail('Question')}">💬 Ask a question</a>
        <a class="menu__item" href="${mail('Feature idea')}">💡 Suggest a feature</a>
        <a class="menu__item" href="${mail('Bug', bug)}">🐞 Report a bug</a>
      </div>
      <p class="help-email muted small">Or email ${name} at <b>${esc(email)}</b>
        <button class="link-btn" data-act="copyHelpEmail">Copy</button></p>`);
  },
  copyHelpEmail() {
    copyText(CONFIG.CONTACT_EMAIL.join('@'), 'Email copied ✓');
  },
  editProfile() {
    openProfileForm();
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

const ACTIONS = Object.assign({}, join.actions, matches.actions, trip.actions, cities.actions, city.actions, crew.actions, shellActions);

function currentRoute() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  return ROUTES[name] ? { name, arg: decodeURIComponent(arg || '') } : { name: 'matches', arg: '' };
}

const $ = (s) => document.querySelector(s);
let lastRouteKey = '';

function render() {
  const view = $('#view');
  const ready = store.ready;

  document.body.dataset.screen = ready ? 'app' : 'join';
  $('#demo-flag').hidden = !IS_DEMO;

  if (store.session.code && !store.data) {
    view.innerHTML = `<div class="loading"><div class="loading__ball">⚽</div><p>Loading the crew…</p></div>`;
    return;
  }
  if (!ready) {
    closeSheet({ force: true }); // e.g. the PIN stopped working mid-save
    // Don't wipe the join screen while someone is typing in it.
    const key = !store.session.code ? 'join-code' : store.me ? `join-pin/${store.me}/${sel.member(store.me).hasPin}` : 'join-name';
    if (lastRouteKey !== key) view.innerHTML = join.render();
    lastRouteKey = key;
    return;
  }

  const r = currentRoute();
  const key = `${r.name}/${r.arg}`;
  // Keep the schedule grid's own scroll position across re-renders (e.g. after an RSVP).
  const grid = view.querySelector('.sched-scroll');
  const gridPos = grid && key === lastRouteKey ? [grid.scrollLeft, grid.scrollTop] : null;
  view.innerHTML = ROUTES[r.name].render(r.arg);
  if (key !== lastRouteKey) window.scrollTo(0, 0);
  lastRouteKey = key;
  const grid2 = view.querySelector('.sched-scroll');
  if (grid2 && gridPos) [grid2.scrollLeft, grid2.scrollTop] = gridPos;
  measureBars();
  mountFrozenHeader(view);

  const tab = r.name === 'city' ? 'cities' : r.name;
  document.querySelectorAll('.tabbar a, .topnav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  $('#me-btn').innerHTML = avatar(store.me, { ring: true });
  $('#sync').classList.toggle('on', store.syncing || store.saving);
  $('#sync').classList.toggle('sync--saving', store.saving);
}

// Heights of the sticky filters bar and the bottom tab bar, so the schedule grid
// can size its own scroll area to what's left of the screen.
function measureBars() {
  const h = (el) => (el && getComputedStyle(el).display !== 'none' ? el.getBoundingClientRect().height : 0);
  const root = document.documentElement.style;
  root.setProperty('--filters-h', `${h(document.querySelector('#view .filters'))}px`);
  root.setProperty('--tabbar-h', `${h(document.querySelector('.tabbar'))}px`);
}
window.addEventListener('resize', measureBars);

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
