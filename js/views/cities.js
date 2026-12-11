// Grid of host cities as chevron cards.

import { store, sel } from '../store.js';
import { slug, isAttending } from '../util.js';
import { cityChevron } from '../ui.js';

export function render() {
  const cards = store.data.cities.map((c) => {
    const crew = new Set([
      ...sel.tripsIn(c.name).map((t) => t.member.toLowerCase()),
      ...store.data.rsvps.filter((r) => isAttending(r.status) && sel.match(r.match)?.city === c.name).map((r) => r.member.toLowerCase()),
    ]);
    const n = sel.matchesIn(c.name).length;
    const sub = `${n} matches${crew.size ? ` · <b>${crew.size} crew</b>` : ''}`;
    return `<a class="city-link" href="#/city/${slug(c.name)}">${cityChevron(c.name, { sub })}</a>`;
  });
  return `<section class="page">
    <header class="page-head"><h1>Host cities</h1><p>Who's where, shared Airbnbs, plans and the crew guide.</p></header>
    <div class="city-grid">${cards.join('')}</div>
  </section>`;
}

export const actions = {};
