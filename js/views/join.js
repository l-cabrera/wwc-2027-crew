// Join flow: 1) group code, 2) pick (or add) your name, 3) your PIN.

import { store, sel } from '../store.js';
import { IS_DEMO, DEMO_CODE, DEMO_PIN } from '../api.js';
import { CONFIG } from '../config.js';
import { esc, COLORS, MEMBER_COLORS } from '../util.js';
import { toast, avatar } from '../ui.js';

const hero = (sub, compact = false) => `
  <div class="join-hero ${compact ? 'join-hero--compact' : ''}">
    <div class="join-hero__shapes" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <p class="join-hero__kicker">${esc(CONFIG.CREW_NAME)} · Women's World Cup</p>
    <h1 class="join-hero__title">Brasil<br>2027</h1>
    <p class="join-hero__sub">${sub}</p>
  </div>`;

export function render() {
  if (!store.session.code) {
    return `<section class="join">
      ${hero('Find your crew, your matches and your couch for the summer.')}
      <form class="join-card" data-submit="joinCode">
        <label class="field">
          <span>Group code</span>
          <input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="Ask the group chat" autofocus>
        </label>
        <button class="btn btn--primary btn--block" type="submit">Let's go</button>
        ${IS_DEMO ? `<p class="hint">Demo mode with sample data. Code: <b>${DEMO_CODE}</b></p>` : ''}
      </form>
    </section>`;
  }

  if (store.me) return renderPin();

  const members = [...store.data.members].sort((a, b) => a.name.localeCompare(b.name));
  return `<section class="join">
    ${hero('Who are you?', true)}
    <div class="join-card">
      <label class="field"><span>Find your name</span>
        <input type="search" data-input="filterMembers" placeholder="Search…" autocomplete="off">
      </label>
      <div class="member-list">
        ${members
          .map(
            (m) => `<button class="member-row" data-act="pickMember" data-name="${esc(m.name)}" data-search="${esc(m.name.toLowerCase())}">
              ${avatar(m.name, { size: 'lg' })}
              <span>${esc(m.name)}</span><span class="member-row__go">→</span>
            </button>`,
          )
          .join('')}
      </div>
      <details class="new-member">
        <summary>I'm new, add me</summary>
        <form data-submit="addMe">
          <label class="field"><span>Your name (as the crew knows you)</span>
            <input name="name" required maxlength="40" placeholder="e.g. Sam or Sam & Alex">
          </label>
          <fieldset class="color-pick"><legend>Pick a color</legend>
            ${MEMBER_COLORS.map((c, i) => `<label><input type="radio" name="color" value="${c}" ${i === 0 ? 'checked' : ''}><i style="--sw:${COLORS[c]}"></i></label>`).join('')}
          </fieldset>
          ${pinField('Pick a 4-digit PIN')}
          <p class="hint">You'll need it to sign in on a new phone. It keeps others from changing your RSVPs.</p>
          <button class="btn btn--primary btn--block" type="submit">Join the crew</button>
        </form>
      </details>
      <button class="link-btn" data-act="signOut">Use a different group code</button>
    </div>
  </section>`;
}

const pinField = (label) => `<label class="field"><span>${label}</span>
    <input class="pin-input" type="password" name="pin" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="••••" title="4 digits">
  </label>`;

function renderPin() {
  const m = sel.member(store.me);
  const known = store.data.members.some((x) => x.name.toLowerCase() === store.me.toLowerCase());
  const has = m.hasPin;
  return `<section class="join">
    ${hero(has ? 'Welcome back' : 'One quick thing', true)}
    <form class="join-card" data-submit="submitPin">
      <div class="pin-who">${avatar(store.me, { size: 'lg' })}<b>${esc(store.me)}</b></div>
      ${
        has
          ? `${pinField('Your PIN')}<p class="hint">Forgot it? <button type="button" class="link-btn link-btn--inline" data-act="openHelp">Message ${esc(CONFIG.CONTACT_NAME)}</button>, who can look it up or reset it.</p>`
          : `${pinField('Set a 4-digit PIN for your name')}
             <p class="hint">${known ? 'Your name doesn’t have a PIN yet.' : ''} From now on, changes to your RSVPs and travel need it. Pick something you'll remember; ${esc(CONFIG.CONTACT_NAME)} can look it up if you forget.</p>`
      }
      ${IS_DEMO ? `<p class="hint">Demo: sample people use <b>${DEMO_PIN}</b>.</p>` : ''}
      <button class="btn btn--primary btn--block" type="submit">${has ? 'Sign in' : 'Save my PIN'}</button>
      <button class="link-btn" type="button" data-act="notMe">Not ${esc(store.me)}? Pick another name</button>
    </form>
  </section>`;
}

/** Disable a submit button with a spinner; returns a function that restores it. */
function busy(btn, label) {
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner" aria-hidden="true"></span>${label}`;
  return () => {
    btn.disabled = false;
    btn.innerHTML = html;
  };
}

export const actions = {
  async joinCode(form) {
    const code = form.code.value.trim();
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Checking…';
    try {
      await store.login(code);
    } catch (e) {
      toast(e.message, 'err');
      btn.disabled = false;
      btn.textContent = "Let's go";
    }
  },
  filterMembers(input) {
    const q = input.value.trim().toLowerCase();
    document.querySelectorAll('.member-row').forEach((el) => (el.hidden = !!q && !el.dataset.search.includes(q)));
  },
  pickMember(el) {
    store.selectMember(el.dataset.name);
    setTimeout(() => document.querySelector('.pin-input')?.focus(), 50);
  },
  notMe() {
    store.switchMember();
  },
  async submitPin(form) {
    const pin = form.pin.value.trim();
    if (!/^\d{4}$/.test(pin)) return toast('The PIN is 4 digits.', 'err');
    const restore = busy(form.querySelector('[type=submit]'), 'Checking…');
    try {
      await store.enterPin(pin);
      location.hash = '#/trip';
      toast(`Hi, ${store.me}!`);
    } catch (e) {
      restore();
      form.pin.value = '';
      form.pin.focus();
      toast(e.message, 'err');
    }
  },
  async addMe(form) {
    const name = form.name.value.trim().replace(/\s+/g, ' ');
    const pin = form.pin.value.trim();
    if (!name) return;
    if (store.data.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast('That name is taken. Pick it from the list if it is you.', 'err');
      return;
    }
    if (!/^\d{4}$/.test(pin)) return toast('The PIN is 4 digits.', 'err');
    const restore = busy(form.querySelector('[type=submit]'), 'Adding you…');
    try {
      await store.createMember(name, form.color.value, pin);
      location.hash = '#/matches';
      toast(`Welcome, ${name}! Add a photo from the menu up top.`);
    } catch (e) {
      restore();
      toast(e.message, 'err');
    }
  },
  signOut() {
    store.signOut();
  },
};
