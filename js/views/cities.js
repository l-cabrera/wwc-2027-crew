// Host cities on a stylized map of Brazil, plus straight-line distances between them.

import { store, sel } from '../store.js';
import { esc, slug, isAttending, cityMeta, cityStyle } from '../util.js';
import { cityChevron } from '../ui.js';
import { BRAZIL_PATH, BRAZIL_VIEWBOX, CITY_COORDS, KM_PER_UNIT, project } from '../data/brazil.js';

const [VW, VH] = BRAZIL_VIEWBOX;
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const COORDS = new Map(Object.entries(CITY_COORDS).map(([k, v]) => [plain(k), v]));
const coordsOf = (name) => COORDS.get(plain(name)) || null;

function crewIn(city) {
  return new Set([
    ...sel.tripsIn(city).map((t) => t.member.toLowerCase()),
    ...store.data.rsvps.filter((r) => isAttending(r.status) && sel.match(r.match)?.city === city).map((r) => r.member.toLowerCase()),
  ]).size;
}

function km(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round((2 * R * Math.asin(Math.sqrt(h))) / 10) * 10;
}

function mapHtml(cities) {
  const pins = cities.map((c) => {
    const [lat, lon, side] = coordsOf(c.name);
    const [x, y] = project(lat, lon);
    const n = sel.matchesIn(c.name).length;
    const crew = crewIn(c.name);
    return `<a class="bmap__city bmap__city--${side}" href="#/city/${slug(c.name)}" style="left:${((x / VW) * 100).toFixed(2)}%;top:${((y / VH) * 100).toFixed(2)}%;${cityStyle(c.name)}">
      <span class="bmap__pin"></span>
      <span class="bmap__label"><b>${esc(cityMeta(c.name).code)}</b> ${esc(c.name)}<small>${n} matches${crew ? ` · <strong>${crew} crew</strong>` : ''}</small></span>
    </a>`;
  });
  const bar = 500 / KM_PER_UNIT;
  return `<div class="bmap-wrap"><div class="bmap" style="aspect-ratio:${VW}/${VH}">
    <svg class="bmap__land" viewBox="0 0 ${VW} ${VH}" aria-hidden="true">
      <path d="${BRAZIL_PATH}"/>
      <g class="bmap__scale" transform="translate(${(VW - bar - 8).toFixed(1)} ${VH - 14})">
        <path d="M0,-4V0H${bar.toFixed(1)}V-4"/>
        <text x="${(bar / 2).toFixed(1)}" y="-8">500 km</text>
      </g>
    </svg>
    ${pins.join('')}
  </div></div>`;
}

function distancesHtml(cities) {
  const pts = cities.map((c) => coordsOf(c.name));
  const head = cities.map((c) => `<th style="${cityStyle(c.name)}"><span class="dist__code">${esc(cityMeta(c.name).code)}</span></th>`).join('');
  const rows = cities.map((c, i) => `<tr><th style="${cityStyle(c.name)}"><span class="dist__code">${esc(cityMeta(c.name).code)}</span> <span class="dist__name">${esc(c.name)}</span></th>${
    cities.map((_, j) => (i === j ? '<td class="dist__self">·</td>' : `<td>${km(pts[i], pts[j]).toLocaleString('en')}</td>`)).join('')
  }</tr>`).join('');
  return `<details class="dist">
    <summary>Distances between cities (km, straight line)</summary>
    <div class="dist__wrap"><table><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">Roads are longer. Anything past ~1,000 km is realistically a flight.</p>
  </details>`;
}

export function render() {
  const all = store.data.cities;
  // North to south, so the distance table reads like the map.
  const onMap = all.filter((c) => coordsOf(c.name)).sort((a, b) => coordsOf(b.name)[0] - coordsOf(a.name)[0]);
  const offMap = all.filter((c) => !coordsOf(c.name));
  const extra = offMap.length
    ? `<div class="city-grid">${offMap.map((c) => `<a class="city-link" href="#/city/${slug(c.name)}">${cityChevron(c.name, { sub: `${sel.matchesIn(c.name).length} matches` })}</a>`).join('')}</div>`
    : '';
  return `<section class="page">
    <header class="page-head"><h1>Host cities</h1><p>Tap a city for who's where, shared Airbnbs, plans and the crew guide.</p></header>
    ${mapHtml(onMap)}
    ${extra}
    ${onMap.length > 1 ? distancesHtml(onMap) : ''}
  </section>`;
}

export const actions = {};
