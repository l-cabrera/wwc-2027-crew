// Profile photos. The snapshot only says which photo *version* each member
// has; the image itself (a small JPEG, ~20 KB) is fetched once and kept in
// localStorage, so the regular snapshot stays small and fast.

import { api, STORAGE_PREFIX } from './api.js';

const KEY = STORAGE_PREFIX + 'photos-v1';
let cache = {};
try {
  cache = JSON.parse(localStorage.getItem(KEY)) || {};
} catch {}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {} // storage full: photos just show as initials
};
const k = (name) => String(name || '').trim().toLowerCase();

/** The image for a member, if we have the version the sheet says they have. */
export function photoUrl(member) {
  if (!member?.photo) return '';
  const p = cache[k(member.name)];
  return p && p.v === member.photo ? p.url : '';
}

/** Remember a photo right away (used when you upload your own). */
export function rememberPhoto(name, v, url) {
  if (url) cache[k(name)] = { v, url };
  else delete cache[k(name)];
  persist();
}

/** Keep a cached photo when its owner changes their name. */
export function renamePhoto(from, to) {
  if (k(from) === k(to) || !cache[k(from)]) return;
  cache[k(to)] = cache[k(from)];
  delete cache[k(from)];
  persist();
}

let inflight = null;
/** Fetch any photos that are new or changed. Resolves true if something changed. */
export async function syncPhotos(members, code) {
  if (inflight || !code) return false;
  const missing = members.filter((m) => m.photo && cache[k(m.name)]?.v !== m.photo).map((m) => m.name);
  // Forget photos people removed.
  const keep = new Set(members.filter((m) => m.photo).map((m) => k(m.name)));
  let changed = false;
  for (const name of Object.keys(cache)) if (!keep.has(name)) (delete cache[name], (changed = true));
  if (!missing.length) {
    if (changed) persist();
    return changed;
  }
  inflight = api
    .call('photos', { code, names: missing })
    .then(({ photos }) => {
      photos.forEach((p) => (cache[k(p.name)] = { v: p.v, url: p.url }));
      persist();
      return true;
    })
    .catch(() => changed)
    .finally(() => (inflight = null));
  return inflight;
}

/** Read an image file, crop it to a centered square and shrink it to a small JPEG data URL. */
export async function squareThumb(file, size = 256) {
  const img = await loadImage(file);
  const side = Math.min(img.width, img.height);
  for (const [px, q] of [[size, 0.82], [size, 0.65], [192, 0.6], [160, 0.5]]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, px, px);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, px, px);
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length < 45000) return url; // a Google Sheets cell holds 50,000 characters
  }
  throw new Error('That photo is too detailed to save. Try another one.');
}

async function loadImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Pick an image file.');
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {}
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read that photo. Try a JPEG or PNG."));
    img.src = URL.createObjectURL(file);
  });
}
