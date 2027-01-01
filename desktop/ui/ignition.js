// The picture on the Website screen: a dashboard, an ignition lock, a key and
// a gloved hand. The hand puts the key in and turns it while the app opens the
// website; the needles then show what the scan found. Drawn here, no images.
//
//   const engine = createIgnition(element);
//   await engine.turnKey();      the hand puts the key in, turns it, and the starter cranks
//   await engine.catches();      it starts: lights on, needles sweep
//   await engine.stalls();       it doesn't: the key goes back
//   engine.gauges({ cars, ready });   engine.set('on' | 'off')   with no animation

const LOCK = { x: 650, y: 178 };
const REST = { x: 70, y: 104, r: 14 }; // the key lying on the ledge
const OUTSIDE = { x: 92, y: 0, r: 0 };
const IN = { x: 0, y: 0, r: 0 };
const START = { x: 0, y: 0, r: 58 };
const ON = { x: 0, y: 0, r: 36 };
const AWAY = { x: 330, y: 190, r: 10 };
const at = (p) => `translate(${p.x}px, ${p.y}px) rotate(${p.r}deg)`;

const SWEEP = 120; // degrees each side of straight up
function gauge(id, x, label) {
  const ticks = Array.from({ length: 13 }, (_, i) => {
    const long = i % 3 === 0;
    return `<line x1="0" y1="-74" x2="0" y2="${long ? -60 : -67}" transform="rotate(${-SWEEP + i * 20})" stroke="${long ? '#e9f2ea' : '#7f9385'}" stroke-width="${long ? 3 : 2}"/>`;
  }).join('');
  return `<g transform="translate(${x} 178)">
    <circle r="92" fill="#1b2a1f"/><circle r="84" fill="#0b120d"/>
    <g class="face">${ticks}
      <text y="38" class="num" id="${id}Num">–</text>
      <text y="58" class="lab">${label}</text>
    </g>
    <g id="${id}Needle" class="needle"><path d="M-4 12 L0 -66 L4 12 Z" fill="#ff7a45"/></g>
    <circle r="9" fill="#2c3f31"/>
  </g>`;
}
const lamp = (id, y, text) => `<g class="light" id="${id}"><circle cx="306" cy="${y}" r="5"/><text x="318" y="${y + 4}">${text}</text></g>`;
// a finger: one round-ended line over a darker one
const finger = (d, w) => `<path d="${d}" stroke="#6b431d" stroke-width="${w + 5}"/><path d="${d}" stroke="#c98d4b" stroke-width="${w}"/>`;

const SVG = `<svg viewBox="0 0 960 360" style="overflow:visible">
  <style>
    .num { font: 700 25px "Segoe UI", system-ui, sans-serif; fill: #f4faf5; text-anchor: middle; }
    .lab { font: 600 11px "Segoe UI", system-ui, sans-serif; fill: #a9bcae; text-anchor: middle; }
    .light text { font: 600 12px "Segoe UI", system-ui, sans-serif; fill: #62756a; }
    .light circle { fill: #2a3a2f; }
    .light.on circle { fill: #4ade80; } .light.on text { fill: #d6e6da; }
    .face { opacity: 0.4; transition: opacity 0.35s; } .lit .face { opacity: 1; }
    .needle { transition: transform 0.9s cubic-bezier(0.3, 1.3, 0.5, 1); }
    .hand path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
    .hand .solid { stroke-width: 5; stroke: #6b431d; fill: #c98d4b; }
    .pos { font: 600 12px "Segoe UI", system-ui, sans-serif; fill: #a9bcae; text-anchor: middle; }
    @media (prefers-reduced-motion: reduce) { .needle, .face { transition: none; } }
  </style>
  <g id="dash">
    <path d="M-900 150 Q 330 -70 1860 130 V360 H-900 Z" fill="#18221b"/>
    <path d="M-900 150 Q 330 -70 1860 130" fill="none" stroke="#35493b" stroke-width="5"/>
    <path d="M-900 318 H1860 V360 H-900 Z" fill="#223027"/><path d="M-900 318 H1860" stroke="#3a4f40" stroke-width="3"/>
    ${gauge('cars', 190, 'used cars')}
    ${gauge('ready', 486, 'ready to post')}
    ${lamp('lampLink', 138, 'Website')}${lamp('lampScan', 178, 'Scan')}${lamp('lampAuto', 218, 'Every 3 h')}
    <g transform="translate(${LOCK.x} ${LOCK.y})">
      <circle r="66" fill="#223027"/>
      <text class="pos" x="0" y="-74">Off</text><text class="pos" x="-22" y="88">Start</text>
      <g id="key">
        <rect x="-26" y="-7" width="112" height="14" rx="3" fill="#cfd6d1"/>
        <path d="M-18 7 v6 h9 v-4 h9 v6 h10 v-8 h9 v5 h9 v-7 Z" fill="#cfd6d1"/>
        <rect x="-20" y="-2" width="100" height="3" fill="#97a39b"/>
        <circle cx="112" cy="0" r="33" fill="#14532d" stroke="#0a2f19" stroke-width="4"/>
        <circle cx="131" cy="0" r="7" fill="#18221b"/>
        <path d="M94 0 l8 9 l14 -17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g id="lockFace">
        <circle r="46" fill="#aeb8b1"/><circle r="38" fill="#7c8a81"/><circle r="38" fill="none" stroke="#56635a" stroke-width="3"/>
        <rect x="-16" y="-5" width="55" height="10" rx="4" fill="#111814"/>
      </g>
      <g id="hand" class="hand">
        <path class="solid" d="M176 26 L330 96 L300 176 L150 92 Z" style="fill:#1f6b3f;stroke:#0f3d23"/>
        <path class="solid" d="M160 20 L192 34 L166 100 L134 82 Z" style="fill:#e9ece9;stroke:#a7b0a9"/>
        ${finger('M150 74 Q 118 74 104 48', 21)}
        ${finger('M156 60 Q 124 62 98 34', 22)}
        <path class="solid" d="M120 18 Q 150 -8 178 26 Q 184 66 150 88 Q 118 84 112 52 Z"/>
        ${finger('M150 12 Q 128 -12 100 -8', 23)}
      </g>
    </g>
  </g>
</svg>`;

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function createIgnition(element) {
  element.innerHTML = SVG;
  const $ = (id) => element.querySelector('#' + id);
  const svg = element.querySelector('svg');
  const key = $('key');
  const hand = $('hand');
  const face = $('lockFace');
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cranking = null;
  let where = REST;

  const place = (el, p) => { el.style.transform = at(p); };
  // moves an element from one pose to the next and leaves it there
  async function move(el, from, to, ms, easing = 'ease-in-out') {
    place(el, to);
    if (still() || document.hidden) return;
    await el.animate([{ transform: at(from) }, { transform: at(to) }], { duration: ms, easing }).finished.catch(() => {});
  }
  const together = (from, to, ms, easing) => Promise.all([move(key, from, to, ms, easing), move(hand, from, to, ms, easing), move(face, { ...IN, r: from.r === REST.r ? 0 : from.r }, { ...IN, r: to.r }, ms, easing)]);
  const needle = (id, share) => { $(id + 'Needle').style.transform = `rotate(${-SWEEP + 2 * SWEEP * Math.min(1, Math.max(0, share))}deg)`; };
  const light = (id, on) => $(id).classList.toggle('on', on);

  function lights(on) {
    svg.classList.toggle('lit', on);
    if (!on) { needle('cars', 0); needle('ready', 0); $('carsNum').textContent = '–'; $('readyNum').textContent = '–'; }
  }

  function set(state) {
    if (cranking) cranking.cancel();
    cranking = null;
    where = state === 'on' ? ON : REST;
    place(key, where);
    place(face, { ...IN, r: state === 'on' ? ON.r : 0 });
    place(hand, AWAY);
    hand.style.visibility = 'hidden';
    lights(state === 'on');
    for (const id of ['lampLink', 'lampScan', 'lampAuto']) light(id, state === 'on');
  }

  async function turnKey() {
    const from = where;
    lights(false);
    hand.style.visibility = 'visible';
    await move(hand, AWAY, from, 360, 'cubic-bezier(0.2, 0.8, 0.3, 1)');
    if (from === REST) {
      await together(REST, OUTSIDE, 380);
      await together(OUTSIDE, IN, 200, 'ease-in');
    }
    await together(from === REST ? IN : from, START, 200);
    where = START;
    svg.classList.add('lit');
    if (!still()) {
      cranking = $('dash').animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-1.5px,1.5px)' }, { transform: 'translate(1.5px,-1px)' }, { transform: 'translate(0,0)' }], { duration: 110, iterations: Infinity });
    }
    await wait(still() ? 0 : 250);
  }

  async function letGo(to) {
    if (cranking) cranking.cancel();
    cranking = null;
    await together(where, to, 180);
    where = to;
    // the hand leaves while the app goes on: nobody waits for it
    move(hand, to, AWAY, 480, 'ease-in').then(() => { hand.style.visibility = 'hidden'; });
  }

  async function catches() {
    lights(true);
    light('lampLink', true);
    needle('cars', 1);
    needle('ready', 1);
    await letGo(ON);
    await wait(still() ? 0 : 200); // the needles are on their way up; gauges() brings them to the count
  }

  async function stalls() {
    lights(false);
    await letGo(IN);
  }

  // A full gauge is the next round number above the lot, so a 9-car and a 124-car lot both move the needle.
  function gauges({ cars, ready, auto = true }) {
    const full = [10, 25, 50, 100, 150, 250, 500, 1000].find((n) => n >= cars) || Math.max(cars, 1);
    needle('cars', cars / full);
    needle('ready', ready / full);
    $('carsNum').textContent = String(cars);
    $('readyNum').textContent = String(ready);
    light('lampScan', true);
    light('lampAuto', auto);
  }

  set('off');
  return { turnKey, catches, stalls, gauges, set, light };
}
