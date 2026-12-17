// Your squad: the people you're traveling with, out of the whole crew.
// With a squad, a "My squad / Everyone" switch shows on Matches and Crew; "My squad"
// filters who's going, travel and plans down to them (store.js does the filtering).

import { store } from '../store.js';
import { esc, same } from '../util.js';
import { avatar, openSheet, run } from '../ui.js';

/** Everyone you could add: signed-in people and anyone with plans, not you. */
function candidates() {
  const full = store.full;
  return full.members
    .filter((m) => !same(m.name, store.me))
    .filter((m) => m.hasPin || store.inSquad(m.name) || full.rsvps.some((r) => same(r.member, m.name)) || full.trips.some((t) => same(t.member, m.name)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The "My squad · Everyone" switch, or nothing if you have no squad yet. */
export function squadSwitch() {
  if (!store.squad.length) return '';
  const btn = (v, label) =>
    `<button class="seg__btn ${(v === 'all') === (store.squadView === 'all') ? 'on' : ''}" data-act="setSquadView" data-v="${v}">${label}</button>`;
  return `<div class="seg seg--squad" role="group" aria-label="Show">${btn('squad', `★ My squad · ${store.squad.length}`)}${btn('all', 'Everyone')}</div>`;
}

function openSquadPicker() {
  const people = candidates();
  const row = (m) => `<label class="squad-pick" data-search="${esc(m.name.toLowerCase())}">
      <input type="checkbox" name="squad" value="${esc(m.name)}" ${store.inSquad(m.name) ? 'checked' : ''}>
      ${avatar(m.name, { size: 'sm' })}<span class="squad-pick__name">${esc(m.name)}</span><i class="squad-pick__tick" aria-hidden="true"></i>
    </label>`;
  openSheet(
    `<h2 class="sheet-title">Your squad</h2>
    <p class="sheet-lede">Pick the people you’re going with. Then you can switch between seeing just them and the whole crew. Only you can see your squad.</p>
    <form class="form" data-form="squad">
      ${people.length > 8 ? `<label class="field"><span class="sr-only">Find someone</span><input type="search" class="squad-search" placeholder="Find someone…" autocomplete="off"></label>` : ''}
      <div class="squad-list">${people.map(row).join('') || '<p class="muted">Nobody else has joined yet.</p>'}</div>
      <div class="btn-row squad-save"><button class="btn btn--primary" type="submit">Save squad</button><span class="muted small squad-count"></span></div>
    </form>`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        const count = () => {
          const n = form.querySelectorAll('input[name=squad]:checked').length;
          form.querySelector('.squad-count').textContent = n ? `${n} picked` : 'Nobody picked: you’ll see everyone';
        };
        count();
        form.addEventListener('change', count);
        form.querySelector('.squad-search')?.addEventListener('input', (e) => {
          const q = e.target.value.trim().toLowerCase();
          form.querySelectorAll('.squad-pick').forEach((el) => (el.hidden = q && !el.dataset.search.includes(q)));
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const squad = [...form.querySelectorAll('input[name=squad]:checked')].map((i) => i.value);
          const had = store.squad.length;
          const ok = await run(() => store.act('setSquad', { squad }), squad.length ? 'Squad saved ✓' : 'Squad cleared', {
            button: e.submitter || form.querySelector('[type=submit]'),
            close: true,
          });
          if (ok && squad.length && !had) store.setSquadView('squad'); // first squad: show it
        });
      },
    },
  );
}

export const actions = {
  setSquadView(el) {
    store.setSquadView(el.dataset.v);
  },
  openSquad() {
    openSquadPicker();
  },
  /** The add / remove button on someone's crew page. */
  async toggleSquad(el) {
    const name = el.dataset.name;
    const on = store.inSquad(name);
    const squad = on ? store.squad.filter((n) => !same(n, name)) : [...store.squad, name];
    await run(() => store.act('setSquad', { squad }), on ? `${name} left your squad` : `${name} is in your squad ✓`, { button: el });
  },
};
