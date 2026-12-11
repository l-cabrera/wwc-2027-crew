// Join flow: 1) group code, 2) pick (or add) your name.

import { store } from '../store.js';
import { IS_DEMO, DEMO_CODE } from '../api.js';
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
          <button class="btn btn--primary btn--block" type="submit">Join the crew</button>
        </form>
      </details>
      <button class="link-btn" data-act="signOut">Use a different group code</button>
    </div>
  </section>`;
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
    store.chooseMember(el.dataset.name);
    location.hash = '#/trip';
  },
  async addMe(form) {
    const name = form.name.value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (store.data.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast('That name is taken. Pick it from the list if it is you.', 'err');
      return;
    }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Adding you…';
    try {
      await store.chooseMember(name, form.color.value);
      location.hash = '#/matches';
      toast(`Welcome, ${name}!`);
    } catch (e) {
      store.switchMember();
      toast(e.message, 'err');
      btn.disabled = false;
      btn.textContent = 'Join the crew';
    }
  },
  signOut() {
    store.signOut();
  },
};
