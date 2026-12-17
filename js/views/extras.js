// Extras: the bracket challenge (full + knockout second chance), its leaderboard, and the Dream XI.
//   #/extras                  hub
//   #/extras/bracket[/Name]   full bracket (yours, or someone's once revealed)
//   #/extras/knockout[/Name]  knockout bracket, from the real Round of 16
//   #/extras/board            leaderboard
//   #/extras/xi[/Name]        Dream XI

import { CONFIG } from '../config.js';
import { store } from '../store.js';
import { esc, same, fmtDay, fmtTime } from '../util.js';
import { avatar, avatarStack, sectionTitle, emptyState, openSheet, closeSheet, toast } from '../ui.js';
import { sideShort as teamShort, sideText, resolveSide, flag } from '../teams.js';

/** Flag + code; an undecided play-off shows both teams ("AUT/SLV"). */
function sideShort(code) {
  const r = resolveSide(code);
  if (r?.path) return `<span class="tteam tteam--path">${r.path.teams.map((t) => flag(t)).join('')}<b>${r.path.teams.map((t) => esc(t.code)).join('/')}</b></span>`;
  return teamShort(code);
}
import {
  GROUPS, ROUNDS, KO_IDS, FINAL, SCORING, groupMatches, evalBracket, evalKnockout, cleanBracket, cleanKnockout,
  R16, kickoff, isLocked, progressOf, totalPicks, score, actual, canon,
} from '../bracket.js';
import { FORMATIONS, POS_LABEL, slotsOf, allPlayers, playerById, emptyXI, fitsSlot, reseat, squadsAreSample } from '../xi.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const matches = () => store.data.matches;
const results = () => store.data.results || [];
const code3 = (code) => canon(code) || code; // a play-off path shows as its winner once known
const resultOf = (id) => results().find((r) => r.match === Number(id));

// ---------------------------------------------------------------------------
// Your picks: edits show at once and save to the sheet a moment after you stop tapping.
// ---------------------------------------------------------------------------

const drafts = {};
const timers = {};
const blank = (kind) => (kind === 'xi' ? emptyXI() : kind === 'bracket' ? { g: {}, order: {}, ko: {}, tb: '' } : { ko: {}, tb: '' });
const entryOf = (kind, name) => store.data.extras.find((x) => x.kind === kind && same(x.member, name));
const isMe = (name) => !name || same(name, store.me);
const dataOf = (kind, name) => (isMe(name) ? drafts[kind] || entryOf(kind, store.me)?.data || blank(kind) : entryOf(kind, name)?.data);

function change(kind, fn) {
  const d = structuredClone(dataOf(kind));
  fn(d);
  drafts[kind] = kind === 'bracket' ? cleanBracket(matches(), d) : kind === 'knockout' ? cleanKnockout(results(), d) : d;
  store.emit();
  clearTimeout(timers[kind]);
  timers[kind] = setTimeout(() => flush(kind), 900);
}

async function flush(kind) {
  clearTimeout(timers[kind]);
  const d = drafts[kind];
  if (!d) return;
  try {
    await store.act('savePrediction', { kind, data: d, progress: progressOf(kind, d, matches(), results()) });
    if (drafts[kind] === d) delete drafts[kind];
  } catch (e) {
    delete drafts[kind];
    toast(e.message, 'err');
    store.emit();
  }
}
addEventListener('pagehide', () => Object.keys(drafts).forEach(flush));
addEventListener('hashchange', () => Object.keys(drafts).forEach(flush));

// ---------------------------------------------------------------------------
// Bits
// ---------------------------------------------------------------------------

const lockText = (kind) => {
  const ids = kind === 'bracket' ? [1] : R16;
  const m = matches().filter((x) => ids.includes(x.id)).sort((x, y) => kickoff(x) - kickoff(y))[0];
  return m ? `${fmtDay(m.date)}, ${fmtTime(m.time)}` : '';
};

function progressBar(done, total, label = '') {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div class="xprog" role="img" aria-label="${done} of ${total}"><i style="width:${pct}%"></i><span>${label || `${done} / ${total}`}</span></div>`;
}

const back = (href = '#/extras', label = 'Extras') => `<a class="back" href="${href}">← ${label}</a>`;

function personHead(kind, name, title) {
  const who = isMe(name) ? '' : `<div class="x-who">${avatar(name)}<span><b>${esc(name)}</b>’s picks</span></div>`;
  return `${back()}<header class="page-head"><h1>${title}</h1>${who}</header>`;
}

// ---------------------------------------------------------------------------
// Hub
// ---------------------------------------------------------------------------

function card({ href, color, kicker, title, body, foot = '' }) {
  return `<a class="x-card" href="${href}" style="--c:var(--${color})">
    <span class="x-card__shape" aria-hidden="true"></span>
    <span class="x-card__kicker">${kicker}</span>
    <span class="x-card__title">${title}</span>
    <span class="x-card__body">${body}</span>
    ${foot}
  </a>`;
}

function renderHub() {
  const ms = matches();
  const bLocked = isLocked('bracket', ms);
  const mineB = dataOf('bracket');
  const bDone = progressOf('bracket', mineB, ms, results());
  const bTotal = totalPicks('bracket', ms);
  const ko = evalKnockout(results(), {});
  const kLocked = isLocked('knockout', ms);
  const mineK = dataOf('knockout');
  const kDone = progressOf('knockout', mineK, ms, results());
  const xi = dataOf('xi');
  const xiCount = xi.p.filter(Boolean).length;
  const entrants = store.data.extras.filter((x) => x.kind === 'bracket' && x.progress > 0).map((x) => x.member);
  const players = allPlayers().length;

  return `<section class="page">
    <header class="page-head"><h1>Extras</h1><p>Games for the crew, before and during the tournament.</p></header>
    <div class="x-cards">
      ${card({
        href: '#/extras/bracket',
        color: 'cyan',
        kicker: bLocked ? 'Locked · the games are on' : `Open · locks ${esc(lockText('bracket'))}`,
        title: 'Bracket challenge',
        body: 'Call every group match (win, draw or loss), then the knockouts all the way to the final.',
        foot: bLocked ? '' : progressBar(bDone, bTotal, bDone ? `${bDone} / ${bTotal} picks` : 'Not started'),
      })}
      ${card({
        href: '#/extras/knockout',
        color: 'pink',
        kicker: !ko.ready ? 'Second chance · opens after the group stage' : kLocked ? 'Locked · the knockouts are on' : `Open · locks ${esc(lockText('knockout'))}`,
        title: 'Knockout bracket',
        body: ko.ready ? 'The real Round of 16 is set. Pick it again, all the way to the final.' : 'Busted bracket? Once the Round of 16 is set, pick the knockouts again from the real teams.',
        foot: ko.ready && !kLocked ? progressBar(kDone, KO_IDS.length) : '',
      })}
      ${card({
        href: '#/extras/xi',
        color: 'lime',
        kicker: players ? (squadsAreSample() ? 'Demo · sample players' : 'Squads are in') : 'When the squads are announced',
        title: 'Dream XI',
        body: 'Your favorite starting 11 from any country, in your formation of choice.',
        foot: players ? progressBar(xiCount, 11, xiCount ? `${xiCount} / 11 players` : 'Not started') : '',
      })}
      ${card({
        href: '#/extras/board',
        color: 'yellow',
        kicker: bLocked ? 'Live' : 'Revealed at the opening kickoff',
        title: 'Leaderboard',
        body: entrants.length ? `${plural(entrants.length, 'person has', 'people have')} started a bracket.` : 'Nobody has started a bracket yet. Be the first!',
        foot: entrants.length ? `<span class="x-card__people">${avatarStack(entrants, 8)}</span>` : '',
      })}
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Brackets
// ---------------------------------------------------------------------------

let bracketTab = '';

/** Win / draw / win buttons for a group match. */
function groupMatchRow(m, pick, { readOnly, res }) {
  const a = res ? actual(res, m.home) : null;
  const mark = (o) => (pick === o ? (a ? (a.outcome === o ? 'is-right' : 'is-wrong') : 'on') : a && a.outcome === o ? 'is-actual' : '');
  const btn = (o, label) =>
    `<button class="x3__btn ${mark(o)}" ${readOnly ? 'disabled' : `data-act="pickGroup" data-id="${m.id}" data-o="${o}"`} aria-pressed="${pick === o}">${label}</button>`;
  return `<div class="x3">
    <div class="x3__meta">#${m.id} · ${fmtDay(m.date)}${a ? ` · <b>${res.hg}–${res.ag}</b>` : ''}</div>
    <div class="x3__btns">${btn('H', sideShort(m.home))}${btn('D', 'Draw')}${btn('A', sideShort(m.away))}</div>
  </div>`;
}

function groupCard(g, data, ev, { readOnly }) {
  const gms = groupMatches(matches(), g);
  const rows = ev.tables[g];
  const ties = ev.ties[g] || [];
  const tiedWith = (code) => ties.find((t) => t.includes(code));
  const tableRows = rows
    .map((r, i) => {
      const tie = !readOnly && tiedWith(r.code);
      const up = tie && tie.indexOf(r.code) > 0;
      const down = tie && tie.indexOf(r.code) < tie.length - 1;
      return `<tr class="${i < 2 ? 'adv' : ''} ${tiedWith(r.code) ? 'tied' : ''}">
        <td class="xt__pos">${i + 1}</td><td class="xt__team">${sideShort(r.code)}</td>
        <td class="xt__rec">${r.w}-${r.d}-${r.l}</td><td class="xt__pts">${r.pts}</td>
        <td class="xt__move">${up ? `<button class="xt__mv" data-act="tieMove" data-g="${g}" data-code="${esc(r.code)}" data-dir="-1" aria-label="Move up">↑</button>` : ''}${down ? `<button class="xt__mv" data-act="tieMove" data-g="${g}" data-code="${esc(r.code)}" data-dir="1" aria-label="Move down">↓</button>` : ''}</td>
      </tr>`;
    })
    .join('');
  const picked = gms.filter((m) => data.g?.[m.id]).length;
  return `<article class="x-group">
    <header class="x-group__head"><h3>Group ${g}</h3><span>${picked}/${gms.length}</span></header>
    ${gms.map((m) => groupMatchRow(m, data.g?.[m.id], { readOnly, res: resultOf(m.id) })).join('')}
    <table class="xt"><thead><tr><th></th><th>Team</th><th>W-D-L</th><th>Pts</th><th></th></tr></thead><tbody>${tableRows}</tbody></table>
    ${ties.length && !readOnly ? '<p class="x-note">Level on points: use ↑↓ to put them in the order you think they’ll finish.</p>' : ''}
  </article>`;
}

/** A knockout match: team / draw → penalties / team. */
function koMatch(kind, m, { readOnly }) {
  const meta = matches().find((x) => x.id === m.id);
  const res = resultOf(m.id);
  const a = res ? actual(res) : null;
  const p = m.pick || {};
  const known = m.home && m.away;
  const grade = (code) => (a?.winner && p.w === code ? (canon(code) === canon(a.winner) ? 'is-right' : 'is-wrong') : p.w === code && !p.pk ? 'on' : '');
  const side = (code) =>
    `<button class="x3__btn ${p.w === code && !p.pk ? grade(code) || 'on' : a?.winner && canon(a.winner) === canon(code) && !p.w ? 'is-actual' : ''}" ${readOnly || !known ? 'disabled' : `data-act="pickKO" data-kind="${kind}" data-id="${m.id}" data-w="${esc(code)}"`}>${code ? sideShort(code) : '<span class="x-tbd">TBD</span>'}</button>`;
  const drawOn = p.pk;
  const pens = drawOn
    ? `<div class="x3__pens"><span>Who wins on penalties?</span>${[m.home, m.away]
        .map((code) => `<button class="x-pk ${p.w === code ? grade(code) || 'on' : ''}" ${readOnly ? 'disabled' : `data-act="pickKO" data-kind="${kind}" data-id="${m.id}" data-w="${esc(code)}" data-pk="1"`}>${sideShort(code)}</button>`)
        .join('')}</div>`
    : '';
  return `<div class="x3 x3--ko">
    <div class="x3__meta">#${m.id}${meta ? ` · ${fmtDay(meta.date)} · ${esc(meta.city)}` : ''}${a ? ` · <b>${esc(code3(res.home))} ${res.hg}–${res.ag} ${esc(code3(res.away))}${res.pk ? ` (${esc(code3(res.pk))} on pens)` : ''}</b>` : ''}</div>
    <div class="x3__btns">${side(m.home)}<button class="x3__btn ${drawOn ? 'on' : ''}" ${readOnly || !known ? 'disabled' : `data-act="pickKO" data-kind="${kind}" data-id="${m.id}" data-draw="1"`}>Draw<small>→ pens</small></button>${side(m.away)}</div>
    ${pens}
  </div>`;
}

function koSections(kind, ko, { readOnly }) {
  const champ = ko[FINAL]?.pick?.w;
  return `${ROUNDS.map(
    (r) => `${sectionTitle(r.label, `<span class="x-pts">${r.pts} pts each</span>`)}
      <div class="x-ko">${r.ids.map((id) => koMatch(kind, ko[id], { readOnly })).join('')}</div>`,
  ).join('')}
  ${champ ? `<div class="x-champ"><span class="x-champ__kicker">${readOnly ? 'Champion pick' : 'Your champion'}</span><span class="x-champ__team">${sideShort(champ)}<b>${esc(sideText(champ))}</b></span></div>` : ''}`;
}

function tiebreaker(kind, data, { readOnly }) {
  return `<div class="x-tb">
    <label class="field"><span>Tiebreaker: total goals in the final</span>
      <input type="number" inputmode="numeric" min="0" max="30" value="${esc(data.tb ?? '')}" ${readOnly ? 'disabled' : `data-change="setTiebreaker" data-kind="${kind}"`} placeholder="e.g. 3"></label>
    <p class="muted small">Penalty shoot-out goals don’t count. Closest wins a tie on points.</p>
  </div>`;
}

function renderBracket(name) {
  const ms = matches();
  const locked = isLocked('bracket', ms);
  const data = dataOf('bracket', name);
  if (!isMe(name) && !data) return `<section class="page">${back('#/extras/board', 'Leaderboard')}${emptyState('Hidden until kickoff', 'Brackets are revealed when the opening match kicks off.')}</section>`;
  const readOnly = locked || !isMe(name);
  const ev = evalBracket(ms, data);
  const tab = bracketTab || (ev.groupsDone ? 'ko' : 'groups');
  const seg = `<div class="seg" role="group" aria-label="Stage">
      <button class="seg__btn ${tab === 'groups' ? 'on' : ''}" data-act="bracketTab" data-v="groups">Groups · ${ev.groupPicked}/${ev.groupTotal}</button>
      <button class="seg__btn ${tab === 'ko' ? 'on' : ''}" data-act="bracketTab" data-v="ko">Knockouts · ${ev.koPicked}/${ev.koTotal}</button>
    </div>`;
  const status = locked
    ? `<p class="x-status x-status--locked">🔒 Locked at the opening kickoff${results().length ? ` · ${score('bracket', data, ms, results()).total} pts so far` : ''}</p>`
    : `<p class="x-status">Open until the opening kickoff, ${esc(lockText('bracket'))}. Picks save as you go.</p>`;
  const body =
    tab === 'groups'
      ? `<div class="x-groups">${GROUPS.map((g) => groupCard(g, data, ev, { readOnly })).join('')}</div>`
      : ev.groupsDone
        ? `${koSections('bracket', ev.ko, { readOnly })}${tiebreaker('bracket', data, { readOnly })}`
        : emptyState('Groups first', `Pick all ${ev.groupTotal} group matches and your Round of 16 fills in from your tables.`, `<button class="btn" data-act="bracketTab" data-v="groups">Back to the groups</button>`);
  return `<section class="page page--x">
    ${personHead('bracket', name, 'Bracket challenge')}
    ${status}
    ${isMe(name) ? progressBar(ev.groupPicked + ev.koPicked + (data.tb !== '' && data.tb != null ? 1 : 0), ev.groupTotal + ev.koTotal + 1, `${ev.groupPicked + ev.koPicked} / ${ev.groupTotal + ev.koTotal} picks${data.tb !== '' && data.tb != null ? ' + tiebreaker' : ''}`) : ''}
    <div class="x-seg">${seg}</div>
    ${body}
  </section>`;
}

function renderKnockout(name) {
  const ms = matches();
  const ev0 = evalKnockout(results(), {});
  if (!ev0.ready)
    return `<section class="page page--x">${personHead('knockout', name, 'Knockout bracket')}
      ${emptyState('Opens after the group stage', 'Once the real Round of 16 is set (after July 8), you get a second chance: pick the knockouts again from the teams that made it. It has its own leaderboard.')}</section>`;
  const locked = isLocked('knockout', ms);
  const data = dataOf('knockout', name);
  if (!isMe(name) && !data) return `<section class="page">${back('#/extras/board', 'Leaderboard')}${emptyState('Hidden until kickoff', 'Knockout brackets are revealed when the Round of 16 kicks off.')}</section>`;
  const readOnly = locked || !isMe(name);
  const ev = evalKnockout(results(), data);
  return `<section class="page page--x">
    ${personHead('knockout', name, 'Knockout bracket')}
    ${locked ? `<p class="x-status x-status--locked">🔒 Locked at the first Round of 16 kickoff</p>` : `<p class="x-status">Open until ${esc(lockText('knockout'))}. Picks save as you go.</p>`}
    ${isMe(name) && !locked ? progressBar(ev.koPicked, ev.koTotal) : ''}
    ${koSections('knockout', ev.ko, { readOnly })}
    ${tiebreaker('knockout', data, { readOnly })}
  </section>`;
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

let boardTab = 'bracket';

function renderBoard() {
  const ms = matches();
  const kind = boardTab;
  const locked = isLocked(kind, ms);
  const entries = store.data.extras.filter((x) => x.kind === kind);
  const total = totalPicks(kind, ms);
  const seg = `<div class="seg" role="group" aria-label="Game">
    <button class="seg__btn ${kind === 'bracket' ? 'on' : ''}" data-act="boardTab" data-v="bracket">Bracket</button>
    <button class="seg__btn ${kind === 'knockout' ? 'on' : ''}" data-act="boardTab" data-v="knockout">Knockout</button>
  </div>`;
  let body;
  if (!locked) {
    const rows = entries
      .filter((x) => x.progress > 0)
      .sort((a, b) => b.progress - a.progress || a.member.localeCompare(b.member))
      .map((x) => `<li class="x-row">${avatar(x.member)}<span class="x-row__name">${esc(x.member)}</span>${progressBar(x.progress, total, x.progress >= total ? 'All in ✓' : `${x.progress} / ${total}`)}</li>`)
      .join('');
    body = `<p class="x-status">Picks are secret until ${kind === 'bracket' ? `the opening kickoff (${esc(lockText('bracket'))})` : 'the first Round of 16 kickoff'}. Until then, here’s who’s in.</p>
      ${rows ? `<ul class="x-rows">${rows}</ul>` : emptyState('Nobody yet', '', `<a class="btn btn--primary" href="#/extras/${kind}">Start yours</a>`)}`;
  } else {
    const scored = entries
      .filter((x) => x.data)
      .map((x) => ({ x, s: score(kind, x.data, ms, results()) }))
      .sort((a, b) => b.s.total - a.s.total || (a.s.tbDiff ?? 99) - (b.s.tbDiff ?? 99) || a.x.member.localeCompare(b.x.member));
    let rank = 0, prev = null;
    const rows = scored
      .map(({ x, s }, i) => {
        if (s.total !== prev) (rank = i + 1), (prev = s.total);
        return `<li><a class="x-row x-row--link ${same(x.member, store.me) ? 'is-me' : ''}" href="#/extras/${kind}/${encodeURIComponent(x.member)}">
          <span class="x-row__rank">${rank}</span>${avatar(x.member)}
          <span class="x-row__name">${esc(x.member)}<small>${kind === 'bracket' ? `groups ${s.group} · knockouts ${s.ko}` : `${s.correct} right`}${s.tbDiff != null ? ` · tiebreak ±${s.tbDiff}` : ''}</small></span>
          <span class="x-row__pts">${s.total}<small>pts</small></span>
        </a></li>`;
      })
      .join('');
    body = rows ? `<ol class="x-rows">${rows}</ol>` : emptyState('No brackets', 'Nobody filled one in this time.');
  }
  const rounds = ROUNDS.map((r) => `${r.label} ${r.pts}`).join(' · ');
  return `<section class="page page--x">
    ${back()}
    <header class="page-head page-head--row"><div><h1>Leaderboard</h1></div>${seg}</header>
    ${body}
    <details class="x-rules"><summary>How scoring works</summary>
      <ul>
        ${kind === 'bracket' ? `<li><b>${SCORING.group} pt</b> for each group match you call right (win, draw or loss).</li>` : ''}
        <li>Knockouts, for picking the team that goes through: <b>${rounds}</b> pts.</li>
        <li><b>+${SCORING.pkBonus}</b> when you also called whether it went to penalties.</li>
        <li>Level on points? The tiebreaker decides: closest guess of total goals in the final.</li>
      </ul>
    </details>
  </section>`;
}

// ---------------------------------------------------------------------------
// Dream XI
// ---------------------------------------------------------------------------

function slotToken(id, i, pos, xi, { readOnly }) {
  const pl = id && playerById(id);
  const cap = id && xi.c === id;
  const inner = pl
    ? `<span class="xi-tok__dot">${sideShort(pl.team)}</span>${cap ? '<span class="xi-tok__c" title="Captain">C</span>' : ''}<span class="xi-tok__name">${esc(pl.name)}</span>`
    : `<span class="xi-tok__dot xi-tok__dot--empty">+</span><span class="xi-tok__name">${pos}</span>`;
  return readOnly
    ? `<span class="xi-tok ${pl ? '' : 'is-empty'}">${inner}</span>`
    : `<button class="xi-tok ${pl ? '' : 'is-empty'}" data-act="xiSlot" data-i="${i}" aria-label="${pl ? esc(pl.name) : `Add a ${POS_LABEL[pos].toLowerCase()}`}">${inner}</button>`;
}

function pitch(xi, { readOnly }) {
  const { pos, rows } = slotsOf(xi.f);
  const lines = [...rows].reverse(); // forwards at the top, keeper at the bottom
  return `<div class="pitch" aria-label="Formation ${esc(xi.f)}">
    <span class="pitch__lines" aria-hidden="true"></span>
    ${lines.map((r) => `<div class="pitch__row">${r.map((i) => slotToken(xi.p[i], i, pos[i], xi, { readOnly })).join('')}</div>`).join('')}
  </div>`;
}

function mostPicked() {
  const xis = store.data.extras.filter((x) => x.kind === 'xi' && x.data);
  const count = new Map();
  for (const x of xis) for (const id of (x.data.p || []).filter(Boolean)) count.set(id, [...(count.get(id) || []), x.member]);
  const top = [...count.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 10);
  if (!top.length) return '';
  return `${sectionTitle('Most picked by the crew')}
    <ol class="x-rows">${top
      .map(([id, who]) => {
        const pl = playerById(id);
        return `<li class="x-row"><span class="x-row__flag">${sideShort(pl.team)}</span><span class="x-row__name">${esc(pl.name)}<small>${esc(POS_LABEL[pl.pos] || '')}</small></span>${avatarStack(who, 4)}<span class="x-row__pts">${who.length}</span></li>`;
      })
      .join('')}</ol>`;
}

function crewXIs() {
  const xis = store.data.extras.filter((x) => x.kind === 'xi' && x.data && (x.data.p || []).some(Boolean) && !same(x.member, store.me));
  if (!xis.length) return '';
  return `${sectionTitle('Crew XIs')}<ul class="x-rows">${xis
    .map((x) => {
      const cap = x.data.c && playerById(x.data.c);
      return `<li><a class="x-row x-row--link" href="#/extras/xi/${encodeURIComponent(x.member)}">${avatar(x.member)}<span class="x-row__name">${esc(x.member)}<small>${esc(x.data.f)}${cap ? ` · captain ${esc(cap.name)}` : ''}</small></span><span class="x-row__go">→</span></a></li>`;
    })
    .join('')}</ul>`;
}

function renderXI(name) {
  if (!allPlayers().length)
    return `<section class="page page--x">${personHead('xi', name, 'Dream XI')}
      ${emptyState('Squads aren’t out yet', 'FIFA names the final squads about a month before the opening match. Once they’re in, pick your favorite starting 11 from any country.')}</section>`;
  const xi = dataOf('xi', name);
  if (!xi) return `<section class="page">${back()}${emptyState('No XI yet', `${esc(name)} hasn’t picked one.`)}</section>`;
  const readOnly = !isMe(name);
  const n = xi.p.filter(Boolean).length;
  const formations = readOnly
    ? `<p class="x-status">${esc(xi.f)}</p>`
    : `<div class="chips x-formations" role="group" aria-label="Formation">${Object.keys(FORMATIONS)
        .map((f) => `<button class="chip ${xi.f === f ? 'on' : ''}" data-act="xiFormation" data-f="${f}">${f}</button>`)
        .join('')}</div>`;
  return `<section class="page page--x">
    ${personHead('xi', name, 'Dream XI')}
    ${squadsAreSample() ? '<p class="x-status">Demo: sample players. The real squads load once FIFA announces them.</p>' : ''}
    ${formations}
    ${pitch(xi, { readOnly })}
    ${readOnly ? '' : `<p class="muted small x-center">${n < 11 ? `Tap a spot to add a player · ${n}/11` : 'Tap a player to swap them or make them captain.'}</p>`}
    ${mostPicked()}
    ${readOnly ? '' : crewXIs()}
  </section>`;
}

/** Player picker for a slot of your XI. */
function openPlayerPicker(i) {
  const xi = dataOf('xi');
  const slotPos = slotsOf(xi.f).pos[i];
  let posFilter = slotPos;
  let q = '';
  const listHtml = () => {
    const taken = new Set(xi.p.filter(Boolean));
    const rows = allPlayers()
      .filter((p) => fitsSlot(p, slotPos) && (slotPos === 'GK' || posFilter === 'ALL' || p.pos === posFilter))
      .filter((p) => !q || `${p.name} ${p.team} ${sideText(p.team)}`.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    return rows.length
      ? rows
          .map((p) => `<button class="x-player" data-pick="${esc(p.id)}" ${taken.has(p.id) ? 'disabled' : ''}>${sideShort(p.team)}<span class="x-player__name">${esc(p.name)}<small>${esc(sideText(p.team))}</small></span><span class="x-pos x-pos--${p.pos}">${p.pos}</span></button>`)
          .join('')
      : '<p class="muted">No players match.</p>';
  };
  const chips = () =>
    slotPos === 'GK'
      ? ''
      : `<div class="chips">${['DF', 'MF', 'FW', 'ALL']
          .map((p) => `<button class="chip ${posFilter === p ? 'on' : ''}" data-pos="${p}">${p === 'ALL' ? 'Anyone' : POS_LABEL[p] + 's'}</button>`)
          .join('')}</div>`;
  openSheet(
    `<h2 class="sheet-title">${slotPos === 'GK' ? 'Pick your goalkeeper' : `Pick a ${POS_LABEL[slotPos].toLowerCase()}`}</h2>
    <label class="field"><span class="sr-only">Search players</span><input type="search" placeholder="Search name or country…" autocomplete="off" data-search></label>
    <div data-chips>${chips()}</div>
    <div class="x-players" data-list>${listHtml()}</div>`,
    {
      onMount(sheet) {
        const list = sheet.querySelector('[data-list]');
        sheet.querySelector('[data-search]').addEventListener('input', (e) => {
          q = e.target.value.trim().toLowerCase();
          list.innerHTML = listHtml();
        });
        sheet.addEventListener('click', (e) => {
          const chip = e.target.closest('[data-pos]');
          if (chip) {
            posFilter = chip.dataset.pos;
            sheet.querySelector('[data-chips]').innerHTML = chips();
            list.innerHTML = listHtml();
          }
          const pick = e.target.closest('[data-pick]');
          if (pick) {
            change('xi', (d) => (d.p[i] = pick.dataset.pick));
            closeSheet();
          }
        });
      },
    },
  );
}

function openSlotMenu(i) {
  const xi = dataOf('xi');
  const pl = playerById(xi.p[i]);
  openSheet(`<div class="x-slot-head">${sideShort(pl.team)}<div><h2 class="sheet-title">${esc(pl.name)}</h2><p class="muted">${esc(sideText(pl.team))} · ${esc(POS_LABEL[pl.pos] || '')}</p></div></div>
    <div class="menu">
      <button class="menu__item" data-act="xiSwap" data-i="${i}">⇄ Swap for someone else</button>
      ${xi.c === pl.id ? '' : `<button class="menu__item" data-act="xiCaptain" data-i="${i}">Ⓒ Make captain</button>`}
      <button class="menu__item menu__item--danger" data-act="xiRemove" data-i="${i}">Remove from my XI</button>
    </div>`);
}

// ---------------------------------------------------------------------------

const extrasOpen = () => CONFIG.EXTRAS_OPEN || new URLSearchParams(location.search).has('extras');

export function render(arg = '') {
  if (!extrasOpen()) {
    return `<section class="page">
      <header class="page-head"><h1>Extras</h1></header>
      <div class="empty x-soon">
        <div class="x-soon__icon" aria-hidden="true">🏆</div>
        <p class="empty__title">Extras coming soon</p>
        <p>Something fun for the crew is on the way.</p>
      </div>
    </section>`;
  }
  const [kind, ...rest] = arg.split('/');
  const name = rest.join('/');
  if (kind === 'bracket') return renderBracket(name);
  if (kind === 'knockout') return renderKnockout(name);
  if (kind === 'board') return renderBoard();
  if (kind === 'xi') return renderXI(name);
  return renderHub();
}

export const actions = {
  pickGroup(el) {
    const id = el.dataset.id, o = el.dataset.o;
    change('bracket', (d) => {
      d.g ||= {};
      if (d.g[id] === o) delete d.g[id];
      else d.g[id] = o;
    });
  },
  tieMove(el) {
    const { g, code } = el.dataset;
    const dir = Number(el.dataset.dir);
    change('bracket', (d) => {
      const rows = evalBracket(matches(), d).tables[g].map((r) => r.code);
      const i = rows.indexOf(code), j = i + dir;
      if (i < 0 || j < 0 || j >= rows.length) return;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      d.order ||= {};
      d.order[g] = rows;
    });
  },
  pickKO(el) {
    const { kind, id, w } = el.dataset;
    change(kind, (d) => {
      d.ko ||= {};
      const cur = d.ko[id] || {};
      if (el.dataset.draw) d.ko[id] = cur.pk ? {} : { w: '', pk: true };
      else if (el.dataset.pk) d.ko[id] = { w, pk: true };
      else d.ko[id] = cur.w === w && !cur.pk ? {} : { w, pk: false };
      if (!d.ko[id].w && !d.ko[id].pk) delete d.ko[id];
    });
  },
  setTiebreaker(el) {
    const v = el.value === '' ? '' : Math.max(0, Math.min(30, Math.round(Number(el.value)) || 0));
    if (v === (dataOf(el.dataset.kind).tb ?? '')) return; // e.g. the blur after a re-render
    change(el.dataset.kind, (d) => (d.tb = v));
  },
  bracketTab(el) {
    bracketTab = el.dataset.v;
    store.emit();
    window.scrollTo(0, 0);
  },
  boardTab(el) {
    boardTab = el.dataset.v;
    store.emit();
  },
  xiFormation(el) {
    change('xi', (d) => Object.assign(d, reseat(d, el.dataset.f)));
  },
  xiSlot(el) {
    const i = Number(el.dataset.i);
    if (dataOf('xi').p[i]) openSlotMenu(i);
    else openPlayerPicker(i);
  },
  xiSwap(el) {
    openPlayerPicker(Number(el.dataset.i));
  },
  xiCaptain(el) {
    change('xi', (d) => (d.c = d.p[Number(el.dataset.i)]));
    closeSheet();
  },
  xiRemove(el) {
    change('xi', (d) => {
      const id = d.p[Number(el.dataset.i)];
      d.p[Number(el.dataset.i)] = '';
      if (d.c === id) d.c = '';
    });
    closeSheet();
  },
};
