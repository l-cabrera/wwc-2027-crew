// Reusable bits of UI: avatars, bottom sheets, toasts, chevron cards.

import { esc, initials, memberColor, isDarkColor, COLORS, cityStyle, cityMeta, statusInfo } from './util.js';
import { sel } from './store.js';
import { photoUrl } from './photos.js';

export function avatar(name, { size = '', ring = false } = {}) {
  const m = sel.member(name);
  const c = memberColor(m);
  const url = photoUrl(m);
  if (url) return `<span class="av av--photo ${size ? 'av--' + size : ''} ${ring ? 'av--ring' : ''}" style="--av:${COLORS[c]}" title="${esc(name)}"><img src="${url}" alt="" loading="lazy"></span>`;
  return `<span class="av ${size ? 'av--' + size : ''} ${ring ? 'av--ring' : ''} ${isDarkColor(c) ? 'av--dark' : ''}" style="--av:${COLORS[c]}" title="${esc(name)}">${esc(initials(name))}</span>`;
}

export function avatarStack(names, max = 5) {
  if (!names.length) return '';
  const shown = names.slice(0, max).map((n) => avatar(n)).join('');
  const more = names.length > max ? `<span class="av av--more">+${names.length - max}</span>` : '';
  return `<span class="av-stack">${shown}${more}</span>`;
}

export function statusPill(status, extra = '') {
  const s = statusInfo(status);
  return `<span class="pill" style="--pill:${COLORS[s.color] || '#eee'}">${esc(s.short)}${extra}</span>`;
}

export function cityChevron(name, { big = false, sub = '' } = {}) {
  return `<div class="chev ${big ? 'chev--big' : ''}" style="${cityStyle(name)}">
    <span class="chev__code">${esc(cityMeta(name).code)}</span>
    <span class="chev__name">${esc(name)}</span>
    ${sub ? `<span class="chev__sub">${sub}</span>` : ''}
  </div>`;
}

export const sectionTitle = (text, right = '') =>
  `<div class="sec-title"><h2>${esc(text)}</h2>${right}</div>`;

export const emptyState = (title, body = '', action = '') =>
  `<div class="empty"><p class="empty__title">${esc(title)}</p>${body ? `<p>${body}</p>` : ''}${action}</div>`;

// ---------------------------------------------------------------------------
// Bottom sheet (dialog). One at a time.
// ---------------------------------------------------------------------------

let sheetCleanup = null;
let sheetSeq = 0; // id of the sheet currently open
let sheetLocked = false; // true while that sheet is saving

export function openSheet(html, { onMount, wide = false } = {}) {
  closeSheet({ force: true });
  const id = ++sheetSeq;
  const root = document.getElementById('sheet-root');
  root.innerHTML = `
    <div class="sheet-backdrop" data-close-sheet></div>
    <section class="sheet ${wide ? 'sheet--wide' : ''}" role="dialog" aria-modal="true" data-sheet-id="${id}">
      <button class="sheet__x" data-close-sheet aria-label="Close">✕</button>
      ${html}
    </section>`;
  root.hidden = false;
  document.body.classList.add('no-scroll');
  const sheet = root.querySelector('.sheet');
  requestAnimationFrame(() => root.classList.add('open'));
  const onKey = (e) => e.key === 'Escape' && closeSheet();
  document.addEventListener('keydown', onKey);
  root.addEventListener('click', onBackdrop);
  sheetCleanup = () => {
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onBackdrop);
  };
  onMount?.(sheet);
  sheet.querySelector('[autofocus]')?.focus();
  return sheet;
}

function onBackdrop(e) {
  if (e.target.closest('[data-close-sheet]')) closeSheet();
}

/**
 * Close the sheet. `id` closes it only if that sheet is still the one open.
 * While a sheet is saving it stays open unless `force` is set.
 */
export function closeSheet({ id, force = false } = {}) {
  const root = document.getElementById('sheet-root');
  if (!root || root.hidden) return;
  if (id != null && id !== sheetSeq) return;
  if (sheetLocked && !force) {
    root.querySelector('.is-busy')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], 260);
    return;
  }
  sheetLocked = false;
  sheetCleanup?.();
  sheetCleanup = null;
  root.classList.remove('open', 'locked');
  root.hidden = true;
  root.innerHTML = '';
  document.body.classList.remove('no-scroll');
}

export const sheetIsOpen = () => !document.getElementById('sheet-root').hidden;

function lockSheet(on) {
  sheetLocked = on;
  document.getElementById('sheet-root').classList.toggle('locked', on);
}

/** Put a button into a "Saving…" state; returns a function that undoes it. */
function setBusy(button, label) {
  const form = button.closest('form');
  const html = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-busy');
  button.innerHTML = `<span class="spinner" aria-hidden="true"></span>${label}`;
  form?.querySelectorAll('input, select, textarea, button').forEach((el) => {
    if (el !== button && !el.disabled) {
      el.disabled = true;
      el.dataset.busyDisabled = '1';
    }
  });
  return () => {
    button.disabled = false;
    button.classList.remove('is-busy');
    button.innerHTML = html;
    form?.querySelectorAll('[data-busy-disabled]').forEach((el) => {
      el.disabled = false;
      delete el.dataset.busyDisabled;
    });
  };
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export function toast(msg, kind = 'ok') {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3000);
}

/**
 * Run a store action from a UI event; show errors as toasts.
 * With `button`, it shows a spinner and (inside a sheet) keeps the sheet open
 * until the sheet confirms; `close` then closes that same sheet on success.
 */
export async function run(promiseFn, okMsg = '', { button = null, busyLabel = 'Saving…', close = false } = {}) {
  const sheetEl = button?.closest('.sheet');
  const id = sheetEl ? Number(sheetEl.dataset.sheetId) : null;
  const restore = button ? setBusy(button, busyLabel) : null;
  if (sheetEl) lockSheet(true);
  try {
    await promiseFn();
    if (okMsg) toast(okMsg);
    if (sheetEl && id === sheetSeq) lockSheet(false);
    if (close && sheetEl) closeSheet({ id });
    return true;
  } catch (e) {
    toast(e.message || 'Something went wrong', 'err');
    return false;
  } finally {
    if (sheetEl && id === sheetSeq) lockSheet(false);
    restore?.();
  }
}

/** Read a <form> into a plain object (trimmed strings). */
export const formData = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
