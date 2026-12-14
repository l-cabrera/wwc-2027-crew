// Small shared helpers: escaping, dates, colors, city metadata.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase() && String(a ?? '').trim() !== '';

export const slug = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export const newId = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---- Palette (from the tournament look: flat, loud color blocks) ----
export const COLORS = {
  cobalt: '#1d1ae6',
  cyan: '#00ddd3',
  yellow: '#ffd21f',
  pink: '#ff3f86',
  orange: '#ff6a1a',
  lime: '#97d82a',
  green: '#16952c',
  purple: '#9a57b8',
};
export const MEMBER_COLORS = Object.keys(COLORS);
export const isDarkColor = (key) => ['cobalt', 'green', 'purple'].includes(key);

export function memberColor(member) {
  if (member?.color && COLORS[member.color]) return member.color;
  const name = typeof member === 'string' ? member : member?.name || '';
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MEMBER_COLORS[h % MEMBER_COLORS.length];
}

export const initials = (name) => {
  const parts = String(name).replace(/[&+]/g, ' ').split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[1][0]).toUpperCase();
};

// ---- Host cities: card colors match the official city tiles ----
export const CITY_META = {
  'Belo Horizonte': { code: 'CNF', bg: 'cyan', accent: 'cobalt' },
  'Brasília': { code: 'BSB', bg: 'yellow', accent: 'cobalt' },
  'Fortaleza': { code: 'FOR', bg: 'cyan', accent: 'pink' },
  'Porto Alegre': { code: 'POA', bg: 'orange', accent: 'lime' },
  'Recife': { code: 'REC', bg: 'lime', accent: 'pink' },
  'Rio de Janeiro': { code: 'GIG', bg: 'pink', accent: 'cobalt' },
  'Salvador': { code: 'SSA', bg: 'yellow', accent: 'green' },
  'São Paulo': { code: 'GRU', bg: 'orange', accent: 'purple' },
};
export function cityMeta(name) {
  return CITY_META[name] || { code: String(name).slice(0, 3).toUpperCase(), bg: 'cyan', accent: 'cobalt' };
}
export const cityStyle = (name) => {
  const m = cityMeta(name);
  return `--c:${COLORS[m.bg]};--a:${COLORS[m.accent]}`;
};

// ---- Dates (all dates are ISO yyyy-mm-dd strings, treated as local calendar days) ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const parseDate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
export const fmtDay = (iso) => {
  if (!iso) return '';
  const d = parseDate(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
};
/** '16:00' → '4:00 PM' (Brazil local time) */
export const fmtTime = (t) => {
  const [h, m] = String(t || '').split(':');
  return m ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : '';
};
export const fmtWeekday = (iso) => (iso ? DAYS[parseDate(iso).getDay()] : '');
export const fmtRange = (a, b) => (a && b ? `${fmtDay(a)} – ${fmtDay(b)}` : fmtDay(a || b) || 'Dates TBD');
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86_400_000);
export const inRange = (iso, a, b) => !!iso && !!a && !!b && iso >= a && iso <= b;
export const rangesOverlap = (a1, b1, a2, b2) => !!(a1 && b1 && a2 && b2) && a1 <= b2 && a2 <= b1;

// ---- RSVP statuses ----
export const STATUSES = [
  { key: 'Going', label: 'Going', short: 'Going', color: 'lime' },
  { key: 'Interested', label: 'Interested', short: 'Maybe', color: 'yellow' },
  { key: 'Need Ticket', label: 'Need a ticket', short: 'Need tix', color: 'pink' },
  { key: 'Extra Ticket', label: 'Have extra ticket', short: 'Extra tix', color: 'cyan' },
];
export const statusInfo = (key) => STATUSES.find((s) => s.key === key) || { key, label: key, short: key, color: 'cream' };
export const isAttending = (status) => status === 'Going' || status === 'Extra Ticket';

export const LODGING = ['Booked', 'Open to Joint Airbnb', 'Need Lodging', 'Staying w/ Friends'];
/** A stay is either a tentative plan or booked. Stays from before this existed count as booked. */
export const isPlanning = (trip) => trip?.plan === 'Planning';
export const LANDING = ['Morning', 'Afternoon', 'Evening'];
export const PLACE_CATEGORIES = [
  { key: 'Food & Drink', icon: '🍽️' },
  { key: 'Nightlife', icon: '🍹' },
  { key: 'Sightseeing', icon: '📸' },
  { key: 'Beach & Outdoors', icon: '🏖️' },
  { key: 'Watch Party', icon: '📺' },
  { key: 'Other', icon: '⭐' },
];
export const placeIcon = (cat) => (PLACE_CATEGORIES.find((c) => c.key === cat) || PLACE_CATEGORIES.at(-1)).icon;

export const TOURNAMENT = { start: '2027-06-24', end: '2027-07-25' };
