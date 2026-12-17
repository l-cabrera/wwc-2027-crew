// Match schedule with crew RSVPs, plus the match detail / RSVP sheet.

import { store, sel } from '../store.js';
import { esc, same, fmtDay, fmtWeekday, fmtTime, cityMeta, cityStyle, STATUSES, statusInfo, isAttending, COLORS, slug } from '../util.js';
import { avatar, avatarStack, statusPill, openSheet, run, emptyState } from '../ui.js';
import { renderGrid } from './schedule.js';
import { squadSwitch } from './squad.js';
import { sideHtml, teamCodes, drawIsIn } from '../teams.js';
import { TEAMS } from '../data/teams.js';

const FKEY = 'wwc-match-filters';
const filters = Object.assign({ view: 'grid', scope: 'all', city: '', stage: '', team: '' }, JSON.parse(sessionStorage.getItem(FKEY) || '{}'));
const saveFilters = () => sessionStorage.setItem(FKEY, JSON.stringify(filters));

const STAGE_GROUPS = [
  ['', 'All stages'],
  ['group', 'Group stage'],
  ...'ABCDEFGH'.split('').map((g) => [`Group ${g}`, `Group ${g}`]),
  ['knockout', 'Knockouts'],
  ['Round of 16', 'Round of 16'],
  ['Quarter-Final', 'Quarter-finals'],
  ['Semi-Final', 'Semi-finals'],
  ['Bronze Final', 'Third place'],
  ['Final', 'Final'],
];

/** "Championship Match (W61 vs W62)" → { label: 'Championship Match', a: 'W61', b: 'W62' } */
export function matchup(s) {
  let label = '';
  let inner = String(s);
  const m = inner.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (m) [, label, inner] = m;
  const [a, b] = inner.split(/\s+vs?\.?\s+/i);
  return { label, a: a || inner, b: b || '' };
}

/** Does this team play in the match? */
export function playsIn(m, code) {
  const t = matchup(m.matchup);
  return teamCodes(t.a, t.b).includes(code);
}

export const teamsHtml = (s) => {
  const t = matchup(s);
  return `${t.label ? `<span class="teams__label">${esc(t.label)}</span>` : ''}<span class="teams">${sideHtml(t.a)}${t.b ? ` <i>vs</i> ${sideHtml(t.b)}` : ''}</span>`;
};

function crewSummary(rsvps) {
  const n = (k) => rsvps.filter((r) => r.status === k).length;
  const bits = [];
  const going = n('Going') + n('Extra Ticket');
  if (going) bits.push(`<b>${going}</b> going`);
  if (n('Interested')) bits.push(`${n('Interested')} maybe`);
  const tix = [];
  if (n('Extra Ticket')) tix.push(`${rsvps.filter((r) => r.status === 'Extra Ticket').reduce((s, r) => s + r.qty, 0)} spare`);
  if (n('Need Ticket')) tix.push(`${rsvps.filter((r) => r.status === 'Need Ticket').reduce((s, r) => s + r.qty, 0)} wanted`);
  return { text: bits.join(' · '), tix: tix.join(' · ') };
}

export function matchCard(m, { compact = false } = {}) {
  const rsvps = sel.rsvpsFor(m.id).filter((r) => r.status !== 'Skipping');
  const mine = rsvps.find((r) => same(r.member, store.me));
  const names = rsvps.filter((r) => isAttending(r.status)).map((r) => r.member);
  const maybes = rsvps.filter((r) => !isAttending(r.status)).map((r) => r.member);
  const sum = crewSummary(rsvps);
  return `<button class="match ${compact ? 'match--compact' : ''} ${mine ? 'match--mine' : ''}" data-act="openMatch" data-id="${m.id}" style="${cityStyle(m.city)}">
    <span class="match__top">
      <span class="match__code">${esc(cityMeta(m.city).code)}</span>
      <span class="match__meta">#${m.id} · ${esc(m.stage)}${compact ? ` · ${fmtWeekday(m.date)} ${fmtDay(m.date)}` : ''}${m.time ? ` · ${fmtTime(m.time)}` : ''}</span>
      ${mine ? statusPill(mine.status) : '<span class="match__add">+ RSVP</span>'}
    </span>
    <span class="match__teams">${teamsHtml(m.matchup)}</span>
    ${compact ? '' : `<span class="match__where">${esc(m.stadium)} · ${esc(m.city)}</span>`}
    <span class="match__crew">
      ${avatarStack([...names, ...maybes], 6)}
      <span class="match__count">${sum.text || '<span class="muted">No one yet</span>'}</span>
      ${sum.tix ? `<span class="match__tix">🎟 ${sum.tix}</span>` : ''}
    </span>
  </button>`;
}

function stageMatches(m) {
  const f = filters.stage;
  if (!f) return true;
  if (f === 'group') return m.stage.startsWith('Group');
  if (f === 'knockout') return !m.stage.startsWith('Group');
  return m.stage === f;
}

export function render() {
  const { matches, cities } = store.data;
  const list = matches.filter((m) => {
    if (filters.city && m.city !== filters.city) return false;
    if (!stageMatches(m)) return false;
    if (filters.team && !playsIn(m, filters.team)) return false;
    const rs = sel.rsvpsFor(m.id).filter((r) => r.status !== 'Skipping');
    if (filters.scope === 'crew' && !rs.length) return false;
    if (filters.scope === 'mine' && !rs.some((r) => same(r.member, store.me))) return false;
    return true;
  });

  const byDate = new Map();
  list.forEach((m) => byDate.set(m.date, [...(byDate.get(m.date) || []), m]));

  const seg = (k, label) => `<button class="seg__btn ${filters.scope === k ? 'on' : ''}" data-act="setScope" data-v="${k}">${label}</button>`;
  const chip = (c) =>
    `<button class="chip ${filters.city === c ? 'on' : ''}" data-act="setCity" data-v="${esc(c)}" style="${c ? cityStyle(c) : ''}">${c ? `<b>${esc(cityMeta(c).code)}</b> ${esc(c)}` : 'All cities'}</button>`;

  const grid = filters.view === 'grid';
  // Follow a team: only once the draw has put teams in the schedule.
  const teamSelect = drawIsIn()
    ? `<select class="select" data-change="setTeam" aria-label="Team">
        <option value="">All teams</option>
        ${[...TEAMS].sort((a, b) => a.name.localeCompare(b.name)).filter((t) => matches.some((m) => playsIn(m, t.code))).map((t) => `<option value="${t.code}" ${filters.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>`
    : '';
  const viewBtn = (k, label) => `<button class="seg__btn ${filters.view === k ? 'on' : ''}" data-act="setView" data-v="${k}">${label}</button>`;

  return `<section class="page ${grid ? 'page--grid' : ''}">
    <header class="page-head page-head--row">
      <div>
        <h1>Matches</h1>
        <p>${matches.length} matches · ${cities.length} cities · tap a match to RSVP</p>
      </div>
      <div class="seg seg--view" role="group" aria-label="View">${viewBtn('grid', '▦ Grid')}${viewBtn('list', '☰ List')}</div>
    </header>
    ${squadSwitch() ? `<div class="squad-bar">${squadSwitch()}</div>` : ''}
    <div class="filters ${grid ? 'filters--grid' : ''}">
      <div class="seg">${seg('all', 'All')}${seg('crew', store.squadOn ? 'Squad' : 'Crew')}${seg('mine', 'Mine')}</div>
      ${
        grid
          ? `${teamSelect}<span class="filters__hint">${filters.scope === 'all' ? 'Solid = going · dashed = interested' : 'Bright = going · half-faded = only interested'}</span>`
          : `${teamSelect}<select class="select" data-change="setStage" aria-label="Stage">
        ${STAGE_GROUPS.map(([v, l]) => `<option value="${esc(v)}" ${filters.stage === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select>
      <div class="chips scroll-x">${chip('')}${cities.map((c) => chip(c.name)).join('')}</div>`
      }
    </div>
    ${
      grid
        ? renderGrid(filters.scope, filters.team)
        : list.length
          ? [...byDate]
              .map(
                ([date, ms]) => `<div class="day-group">
            <h3 class="day"><span class="day__wd">${fmtWeekday(date)}</span>${fmtDay(date)}</h3>
            <div class="match-grid">${ms.map((m) => matchCard(m)).join('')}</div>
          </div>`,
              )
              .join('')
          : emptyState(
              filters.scope === 'mine' ? "You haven't RSVP'd to anything yet" : 'No matches here',
              filters.scope === 'mine' ? 'Switch to “All” and tap a match to say you’re going.' : 'Try clearing a filter.',
              `<button class="btn" data-act="clearFilters">Clear filters</button>`,
            )
    }
  </section>`;
}

// ---------------------------------------------------------------------------
// Match sheet: RSVP form + who's going
// ---------------------------------------------------------------------------

const QTY_LABEL = { Going: 'People in your party', Interested: 'People in your party', 'Need Ticket': 'Tickets you need', 'Extra Ticket': 'Spare tickets you have' };

export function openMatch(id) {
  const m = sel.match(id);
  if (!m) return;
  const mine = sel.myRsvp(id);
  const rsvps = sel.rsvpsFor(id).filter((r) => r.status !== 'Skipping');
  const current = mine?.status && mine.status !== 'Skipping' ? mine.status : '';
  const others = sel.inTown(m.city, m.date, m.date, store.me).filter((p) => !rsvps.some((r) => same(r.member, p.name)));
  const tix = sel.ticketsFor(m.id).sort((a, b) => (same(a.member, store.me) ? -1 : same(b.member, store.me) ? 1 : a.member.localeCompare(b.member)));
  const iHaveOne = tix.some((k) => same(k.member, store.me));
  const buying = ['Going', 'Extra Ticket', 'Need Ticket'].includes(current);
  const tixHtml =
    tix.length || buying
      ? `<h3 class="sheet-h">Purchase numbers</h3>
    ${
      tix.length
        ? `<p class="muted small">Buying for this match? Enter these when you check out to try to sit with the crew, or close by.</p>
      <ul class="tix-list">${tix
        .map(
          (k) => `<li>${avatar(k.member, { size: 'sm' })}<span class="tix-list__name">${esc(k.member)}${same(k.member, store.me) ? ' <em>(you)</em>' : ''}<small>${k.seats} ${k.seats === 1 ? 'seat' : 'seats'}${k.notes ? ` · ${esc(k.notes)}` : ''}</small></span>
          <button class="ticket__number ticket__number--sm" data-act="copyCode" data-code="${esc(k.number)}" title="Copy">${esc(k.number)}<span class="ticket__copy">Copy</span></button></li>`,
        )
        .join('')}</ul>
      ${tix.length > 1 ? `<button class="btn btn--sm" data-act="copyCodes" data-codes="${esc(tix.map((k) => k.number).join('|'))}">Copy all ${tix.length}</button>` : ''}`
        : '<p class="muted small">Nobody has shared a purchase number for this match yet.</p>'
    }
    ${!iHaveOne && current !== 'Need Ticket' ? `<button class="link-btn tix-add" data-act="addTicket" data-match="${m.id}">+ Add my purchase number</button>` : ''}`
      : '';

  const groups = STATUSES.map((s) => {
    const rs = rsvps.filter((r) => r.status === s.key);
    if (!rs.length) return '';
    return `<div class="crew-group">
      <h4>${statusPill(s.key)} <span>${rs.length}</span></h4>
      <ul class="crew-list">${rs
        .map(
          (r) => `<li>${avatar(r.member)}<span class="crew-list__name">${esc(r.member)}${same(r.member, store.me) ? ' <em>(you)</em>' : ''}</span>
          ${r.qty > 1 ? `<span class="crew-list__qty">×${r.qty}</span>` : ''}
          ${r.notes ? `<span class="crew-list__note">${esc(r.notes)}</span>` : ''}</li>`,
        )
        .join('')}</ul>
    </div>`;
  }).join('');

  openSheet(
    `<div class="sheet-hero" style="${cityStyle(m.city)}">
      <p class="sheet-hero__meta"><b>${esc(cityMeta(m.city).code)}</b> #${m.id} · ${esc(m.stage)} · ${fmtWeekday(m.date)} ${fmtDay(m.date)}${m.time ? ` · ${fmtTime(m.time)} local` : ''}</p>
      <h2 class="sheet-hero__teams">${teamsHtml(m.matchup)}</h2>
      <p class="sheet-hero__where">${esc(m.stadium)} · <a href="#/city/${slug(m.city)}" data-close-sheet>${esc(m.city)} →</a></p>
    </div>
    <form class="rsvp-form" data-form="rsvp">
      <h3 class="sheet-h">Your plan</h3>
      <div class="status-pick">
        ${STATUSES.map(
          (s) => `<label class="status-opt" style="--pill:${COLORS[s.color]}">
            <input type="radio" name="status" value="${s.key}" ${current === s.key ? 'checked' : ''} required>
            <span>${esc(s.label)}</span></label>`,
        ).join('')}
      </div>
      <div class="form-row">
        <label class="field field--qty"><span data-qty-label>${QTY_LABEL[current || 'Going']}</span>
          <input type="number" name="qty" min="1" max="20" value="${mine?.qty || 1}" inputmode="numeric">
        </label>
        <label class="field field--grow"><span>Note for the crew</span>
          <input name="notes" maxlength="300" value="${esc(mine?.notes || '')}" placeholder="Section, price, “text me”…">
        </label>
      </div>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">${current ? 'Update' : 'Save'}</button>
        ${current ? `<button class="btn btn--ghost" type="button" data-remove>Remove my RSVP</button>` : ''}
      </div>
    </form>
    <h3 class="sheet-h">${store.squadOn ? 'Your squad' : 'The crew'}</h3>
    ${store.squadOn ? '<p class="muted small">Showing your squad only. Switch to “Everyone” on Matches or Crew to see the whole crew.</p>' : ''}
    ${groups || `<p class="muted">${store.squadOn ? 'Nobody in your squad has RSVP’d yet.' : 'Nobody has RSVP’d yet. Be the first!'}</p>`}
    ${tixHtml}
    ${others.length ? `<p class="also">Also in ${esc(m.city)} that day: ${others.map((p) => `${avatar(p.name, { size: 'sm' })} ${esc(p.name)}`).join(', ')}</p>` : ''}`,
    {
      onMount(sheet) {
        const form = sheet.querySelector('form');
        form.addEventListener('change', () => {
          const s = form.status.value;
          if (s) sheet.querySelector('[data-qty-label]').textContent = QTY_LABEL[s];
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          // Read the values before the form is disabled while saving.
          const rsvp = { match: m.id, status: form.status.value, qty: Number(form.qty.value) || 1, notes: form.notes.value.trim() };
          await run(() => store.act('setRsvp', rsvp), 'Saved to the sheet ✓', { button: e.submitter || form.querySelector('[type=submit]'), close: true });
        });
        sheet.querySelector('[data-remove]')?.addEventListener('click', async (e) => {
          await run(() => store.act('setRsvp', { match: m.id, status: '' }), 'RSVP removed', { button: e.currentTarget, busyLabel: 'Removing…', close: true });
        });
      },
    },
  );
}

export const actions = {
  openMatch: (el) => openMatch(el.dataset.id),
  setView(el) {
    filters.view = el.dataset.v;
    saveFilters();
    store.emit();
  },
  setScope(el) {
    filters.scope = el.dataset.v;
    saveFilters();
    store.emit();
  },
  setCity(el) {
    filters.city = filters.city === el.dataset.v ? '' : el.dataset.v;
    saveFilters();
    store.emit();
  },
  setTeam(el) {
    filters.team = el.value;
    saveFilters();
    store.emit();
  },
  setStage(el) {
    filters.stage = el.value;
    saveFilters();
    store.emit();
  },
  clearFilters() {
    Object.assign(filters, { scope: 'all', city: '', stage: '', team: '' }); // keeps the view
    saveFilters();
    store.emit();
  },
};
