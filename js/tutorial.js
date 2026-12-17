// A quick spotlight tour, started from the "Tutorial" button in the top bar.
// It darkens the screen except for one part, with a short note and Next / Done.

const visible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
};
const first = (...sels) => {
  for (const s of sels) {
    const el = [...document.querySelectorAll(s)].find(visible);
    if (el) return el;
  }
  return null;
};

const STEPS = [
  {
    route: '#/matches',
    target: () => first('.sched-wrap', '.day-group', '#view .page'),
    title: 'Every match, one grid',
    text: 'Tap any game to see who in the crew is going, and to mark whether you’re attending or just interested.',
  },
  {
    target: () => first('.tabbar a[data-tab="trip"]', '.topnav a[data-tab="trip"]'),
    title: 'My trip',
    text: 'Add the cities you’ll be in and your dates, booked or still a plan, so the crew can see where you overlap.',
  },
  {
    target: () => first('.tabbar a[data-tab="crew"]', '.topnav a[data-tab="crew"]'),
    title: 'The crew',
    text: 'Everyone going to Brasil 27: see who’s at which matches and where they’ll be each day, and pick your squad to follow just the people you’re traveling with.',
  },
];

let step = -1;
let root = null;
let timer = 0;

export function startTutorial() {
  if (root) endTutorial();
  root = document.createElement('div');
  root.className = 'tour';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Tutorial');
  root.innerHTML = `<div class="tour__spot"></div>
    <div class="tour__card">
      <p class="tour__count"></p>
      <h2 class="tour__title"></h2>
      <p class="tour__text"></p>
      <div class="tour__btns">
        <button type="button" class="link-btn tour__skip">Skip</button>
        <button type="button" class="btn btn--primary tour__next"></button>
      </div>
    </div>`;
  root.querySelector('.tour__skip').addEventListener('click', endTutorial);
  root.querySelector('.tour__next').addEventListener('click', () => go(step + 1));
  // Taps on the dark part do nothing (so nothing behind it opens by accident).
  root.addEventListener('click', (e) => e.stopPropagation());
  document.body.appendChild(root);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  timer = setInterval(place, 300); // the page re-renders now and then; keep the spotlight on it
  go(0);
}

export function endTutorial() {
  clearInterval(timer);
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', place);
  window.removeEventListener('scroll', place, true);
  root?.remove();
  root = null;
  step = -1;
}

function onKey(e) {
  if (e.key === 'Escape') endTutorial();
  if (e.key === 'ArrowRight' || e.key === 'Enter') go(step + 1);
}

function go(i) {
  if (i >= STEPS.length) return endTutorial();
  step = i;
  const s = STEPS[i];
  if (s.route && location.hash !== s.route) location.hash = s.route;
  window.scrollTo(0, 0);
  root.querySelector('.tour__count').textContent = `${i + 1} of ${STEPS.length}`;
  root.querySelector('.tour__title').textContent = s.title;
  root.querySelector('.tour__text').textContent = s.text;
  const last = i === STEPS.length - 1;
  root.querySelector('.tour__next').textContent = last ? 'Got it' : 'Next';
  root.querySelector('.tour__skip').hidden = last;
  // Wait a frame for the route to render before measuring.
  requestAnimationFrame(() => {
    place();
    root?.querySelector('.tour__next').focus({ preventScroll: true });
  });
}

function place() {
  if (!root || step < 0) return;
  const el = STEPS[step].target();
  const spot = root.querySelector('.tour__spot');
  const card = root.querySelector('.tour__card');
  const vw = innerWidth, vh = innerHeight, pad = 6, gap = 12;
  let r = el ? el.getBoundingClientRect() : { left: vw / 2, top: vh / 2, right: vw / 2, bottom: vh / 2 };
  // Keep the spotlight on screen (the grid can be taller than the phone).
  const left = Math.max(r.left - pad, 4), top = Math.max(r.top - pad, 4);
  const right = Math.min(r.right + pad, vw - 4), bottom = Math.min(r.bottom + pad, vh - 4);
  Object.assign(spot.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });

  const ch = card.offsetHeight, cw = Math.min(340, vw - 24);
  card.style.width = `${cw}px`;
  let y;
  if (vh - bottom - gap >= ch + 8) y = bottom + gap; // below
  else if (top - gap >= ch + 8) y = top - gap - ch; // above
  else y = Math.max(bottom - ch - 16, 12); // big target: sit inside it, near the bottom
  const cx = (left + right) / 2;
  const x = Math.min(Math.max(cx - cw / 2, 12), vw - cw - 12);
  Object.assign(card.style, { left: `${x}px`, top: `${y}px` });
}
