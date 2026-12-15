// Host cities on a stylized map of Brazil, shown as a pop-up from My trip.

import { store, sel } from '../store.js';
import { esc, slug, isAttending, cityMeta, cityStyle } from '../util.js';
import { cityChevron, openSheet } from '../ui.js';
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

/** The host-city map, as a pop-up from My trip. Tapping a city opens its page. */
export function openCitiesMap() {
  const all = store.data.cities;
  const onMap = all.filter((c) => coordsOf(c.name));
  const offMap = all.filter((c) => !coordsOf(c.name));
  const extra = offMap.length
    ? `<div class="city-grid">${offMap.map((c) => `<a class="city-link" href="#/city/${slug(c.name)}">${cityChevron(c.name, { sub: `${sel.matchesIn(c.name).length} matches` })}</a>`).join('')}</div>`
    : '';
  openSheet(
    `<h2 class="sheet-title">Host cities</h2>
    <p class="sheet-lede">Tap a city for who’s there, shared Airbnbs, plans and the crew guide.</p>
    <div class="map-sheet">${mapHtml(onMap)}</div>
    ${extra}`,
    { wide: true },
  );
}

export const actions = {
  openCitiesMap,
};
