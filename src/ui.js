// Everything that is a sign, a button or a word on the screen.
import { UPGRADES, COWS } from './herd.js';

export const $ = (id) => document.getElementById(id);
export const touch = matchMedia('(hover: none)').matches;

const FOIL = { gold: ['#ffd75a', '#ffc21f', '#d98f06'], silver: ['#f7f9fc', '#ccd5e2', '#8d9ab3'], none: ['#e7edf6', '#dbe3ef', '#c3cee0'] };

// A foil milk-bottle cap.
export function cap(kind) {
  const [hi, mid, lo] = FOIL[kind || 'none'];
  const n = 22, edge = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 47 : 42.5;
    edge.push(`${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`);
  }
  const name = kind === 'gold' ? 'Gold cap' : kind === 'silver' ? 'Silver cap' : 'No cap';
  return `<svg viewBox="0 0 100 100" role="img" aria-label="${name}">
    <polygon points="${edge.join(' ')}" fill="${lo}" stroke="${lo}" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="50" cy="49" r="38" fill="${mid}"/>
    <path d="M17 36A36 36 0 0 1 62 14L30 72A36 36 0 0 1 17 36Z" fill="${hi}" opacity="${kind ? 0.75 : 0.4}"/>
    <circle cx="50" cy="49" r="27" fill="none" stroke="${lo}" stroke-width="3"/>
    ${kind ? `<path d="M50 31C58 43 63 49 63 55.5A13 13 0 0 1 37 55.5C37 49 42 43 50 31Z" fill="${lo}"/>` : ''}</svg>`;
}

function rosette(colour) {
  const [main, dark] = { blue: ['#2a55dd', '#1b3591'], red: ['#d9432f', '#8f2314'], white: ['#ffffff', '#c3cee0'] }[colour];
  const petals = Array.from({ length: 18 }, (_, i) => `<ellipse cx="95" cy="34" rx="16" ry="25" fill="${i % 2 ? main : dark}" transform="rotate(${i * 20} 95 88)"/>`).join('');
  return `<svg viewBox="0 0 190 214" role="img" aria-label="${colour} ribbon">
    <path d="M66 118l-24 88 26-13 14 21 22-86z" fill="${dark}"/><path d="M124 118l24 88-26-13-14 21-22-86z" fill="${main}" stroke="${dark}" stroke-width="2"/>
    ${petals}<circle cx="95" cy="88" r="44" fill="#fbfdfa" stroke="#ffc21f" stroke-width="7"/>
    <path d="M95 58C110 80 118 89 118 99A23 23 0 0 1 72 99C72 89 80 80 95 58Z" fill="${main === '#ffffff' ? '#1f3fb4' : main}"/></svg>`;
}

// Her portrait, as painted on the stall door.
function portrait({ coat }) {
  const dark = coat.pattern === 'patches' || coat.pattern === 'belt';
  const face = dark ? coat.b : coat.a, nose = coat.pattern === 'points' ? coat.b : '#f4a9a6';
  return `<svg viewBox="0 0 48 48" aria-hidden="true">
    ${coat.horns ? '<path d="M14 14Q3 12 3 3M34 14Q45 12 45 3" fill="none" stroke="#e3cf9d" stroke-width="4" stroke-linecap="round"/>' : ''}
    <ellipse cx="8" cy="18" rx="7.5" ry="4.5" fill="${coat.pattern === 'points' ? coat.b : face}" transform="rotate(-14 8 18)"/><ellipse cx="40" cy="18" rx="7.5" ry="4.5" fill="${coat.pattern === 'points' ? coat.b : face}" transform="rotate(14 40 18)"/>
    <path d="M12 18Q12 6 24 6T36 18L34 34Q24 44 14 34Z" fill="${face}" stroke="${face === '#fffaf0' ? '#c3cee0' : face}" stroke-width="1.5"/>
    ${coat.pattern === 'patches' ? `<path d="M21 6h6l1.5 20h-9z" fill="${coat.a}"/>` : ''}
    <ellipse cx="24" cy="35" rx="12.5" ry="8.5" fill="${nose}"/><circle cx="19.5" cy="34" r="1.7" fill="#7c4346"/><circle cx="28.5" cy="34" r="1.7" fill="#7c4346"/>
    ${coat.shaggy ? `<path d="M11 8L15 25 18 13 21 26 24 13 27 26 30 13 33 25 37 8Q24 0 11 8Z" fill="${coat.b}"/>` : '<circle cx="16.5" cy="20" r="3" fill="#1d1618"/><circle cx="31.5" cy="20" r="3" fill="#1d1618"/><circle cx="17.5" cy="19" r="1" fill="#fff"/><circle cx="32.5" cy="19" r="1" fill="#fff"/>'}</svg>`;
}

export const show = (screen) => {
  document.body.dataset.screen = screen;
  const main = { card: 'go', tally: 'next', fair: 'onward', paused: 'resume', title: 'start' }[screen];
  if (main && !touch) $(main).focus({ preventScroll: true });
};

// Only touch the page when something changed.
const last = {};
function put(key, value, apply) {
  if (last[key] === value) return;
  last[key] = value;
  apply(value);
}

const pads = [...document.querySelectorAll('.pad')];
const FEELS = [[0.16, 'is about to leave'], [0.34, 'is cross'], [0.55, 'is all right'], [0.8, 'is content'], [2, 'is blissful']];

export function hud(m) {
  const left = m.timeLeft / m.seconds;
  put('truck', Math.round((1 - left) * 200) / 200, (v) => { $('truck').style.left = `calc((100% - 46px) * ${v})`; });
  put('clock', m.holdClock ? 'Take your time' : m.timeLeft < 15 ? 'Nearly here' : 'Truck on its way', (v) => { $('clock').textContent = v; });
  put('hurry', !m.holdClock && m.timeLeft < 15, (v) => document.querySelector('.lane').classList.toggle('hurry', v));
  put('cow', m.cow.name, (v) => { $('cow').textContent = v; });
  const feels = m.phase === 'arriving' ? 'is on her way' : m.phase === 'leaving' ? 'is off to graze' : FEELS.find(([at]) => m.mood < at)[1];
  put('feels', feels, (v) => { $('feels').textContent = v; });
  put('mood', Math.round(m.mood * 100), (v) => {
    $('mood').style.width = `${v}%`;
    $('mood').style.background = v < 34 ? 'var(--barn)' : v < 55 ? 'var(--gold)' : 'var(--clover)';
  });
  put('udder', Math.round((m.udder / m.udderMax) * 100), (v) => { $('udder').style.width = `${v}%`; });
  put('litres', m.litres.toFixed(1), (v) => { $('litres').textContent = v; });
  put('tank', Math.round(Math.min(1, m.litres / m.gold) * 200) / 2, (v) => { $('tank').style.width = `${v}%`; });
  put('met', m.litres >= m.quota, (v) => document.querySelector('.churn').classList.toggle('met', v));
  pads.forEach((pad, i) => {
    const t = m.teats[i], on = m.phase === 'milking';
    put(`fill${i}`, on ? Math.round(t.fill * 40) / 40 : 0, (v) => pad.style.setProperty('--fill', v));
    put(`held${i}`, t.held, (v) => pad.classList.toggle('held', v));
    put(`ready${i}`, on && !t.held && t.fill >= 0.86, (v) => pad.classList.toggle('ready', v));
    put(`pinch${i}`, t.held && t.pinched, (v) => pad.classList.toggle('pinch', v));
  });
  put('streak', m.streak, (v) => {
    const s = $('streak');
    s.classList.toggle('show', v >= 4);
    if (v < 4) return;
    s.firstElementChild.textContent = v;
    s.classList.remove('bump');
    void s.offsetWidth;
    s.classList.add('bump');
  });
  put('kick', !!m.kick && !m.pailAway, (v) => $('pail').classList.toggle('now', v));
  put('away', m.canSendOff && !!m.nextCow && !m.kick, (v) => { $('away').hidden = !v; });
}

export function dayStart(plan) {
  $('day').textContent = plan.name;
  $('quota').textContent = `of ${plan.quota} litres`;
  $('mark').style.left = `${100 / 1.27}%`;
  $('pail').hidden = !plan.kicks;
}

export function coach(text) {
  put('coach', text || '', (v) => {
    if (v) $('coach').textContent = v;
    $('coach').classList.toggle('show', !!v);
  });
}

export function note(text, x, y, kind = '') {
  const n = document.createElement('p');
  n.className = `note ${kind}`;
  n.textContent = text;
  $('notes').append(n);
  const w = n.offsetWidth;
  n.style.translate = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)))}px ${Math.round(y)}px`;
  n.addEventListener('animationend', () => n.remove());
}

// The radio's little sign: what is on, and where the needle is.
export function tuner(now) {
  $('stationName').textContent = now ? `${now.at} ${now.name}` : 'Radio off';
  $('stationSong').textContent = now ? now.song : 'Just the birds';
  $('stationSong').title = now ? now.does : '';
  $('needle').style.left = `${now ? ((Number(now.at) - 86) / 23.5) * 100 : 0}%`;
}

const tags = {};
export function tag(id, text, key, at) {
  let t = tags[id];
  if (!t) {
    if (!at) return;
    t = tags[id] = document.createElement('p');
    t.className = 'tag';
    t.innerHTML = '<kbd></kbd><span></span>';
    $('notes').append(t);
  }
  t.hidden = !at;
  if (!at) return;
  t.firstElementChild.textContent = key;
  t.lastElementChild.textContent = text;
  t.style.translate = `calc(${Math.round(at.x)}px - 50%) ${Math.round(at.y)}px`;
}

export function dayCard(plan) {
  $('cardDay').textContent = plan.week ? `${plan.name}, week ${plan.week + 1}` : plan.name;
  $('cardNote').textContent = plan.note;
  $('cardCows').innerHTML = plan.cows.map((id) => `<li>${portrait(COWS[id])}<p><b>${COWS[id].name}</b><span>${COWS[id].line}</span></p></li>`).join('');
  $('cardGoal').textContent = `Bring in ${plan.quota} litres for a silver cap, ${(plan.quota * 1.27).toFixed(1)} for gold.`;
}

const coins = (n) => `${n} coin${n === 1 ? '' : 's'}`;

export function tallyCard(plan, t, m, { canRetry }) {
  $('cap').innerHTML = cap(t.cap);
  $('tallyHead').textContent = t.cap === 'gold' ? 'Gold cap' : t.cap === 'silver' ? 'Silver cap' : 'Short today';
  const gap = (plan.quota - t.litres).toFixed(1);
  $('tallyLine').textContent = t.cap === 'gold' ? `${t.litres} litres. The dairy sent a thank-you note.`
    : t.cap === 'silver' ? `${t.litres} litres, quota met. Gold was ${(plan.quota * 1.27).toFixed(1)}.`
      : `${t.litres} litres, ${gap} under quota. Full pulls and a happy cow bring in more.`;
  const rows = [['Milk', t.milkPay]];
  if (t.tips) rows.push(['Fed the cat', t.tips]);
  if (t.early) rows.push(['Done before the truck', t.early]);
  $('pay').innerHTML = [...rows, ['Earned', t.coins]].map(([a, b]) => `<tr><td>${a}</td><td>${coins(b)}</td></tr>`).join('')
    .replace(/^/, `<tr><td>Longest run</td><td>${m.bestStreak} pulls</td></tr>${m.spilled >= 0.1 ? `<tr><td>Spilled</td><td>${m.spilled.toFixed(1)} litres</td></tr>` : ''}`);
  $('again').textContent = canRetry ? `Try ${plan.name} again` : '';
}

export function shop(save, buy) {
  $('purse').textContent = coins(save.coins);
  $('shelf').innerHTML = UPGRADES.map((u) => {
    const owned = save.owned.includes(u.id);
    return `<li class="${owned ? 'owned' : ''}"><p><b>${u.name}</b><span>${u.does}</span></p>${owned ? '<em>Yours</em>'
      : `<button data-buy="${u.id}" ${save.coins < u.cost ? 'disabled' : ''} aria-label="Buy ${u.name} for ${u.cost} coins">${coins(u.cost)}</button>`}</li>`;
  }).join('');
  $('shelf').querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => buy(b.dataset.buy)));
}

export function fairCard(colour, caps, litres, week) {
  $('rosette').innerHTML = rosette(colour);
  $('fairHead').textContent = { blue: 'Blue ribbon', red: 'Red ribbon', white: 'White ribbon' }[colour];
  $('fairLine').textContent = `${litres.toFixed(1)} litres in a week. ` + {
    blue: 'Best dairy at the fair, and Duchess knows it.',
    red: 'Second at the fair. A few more gold caps would take the blue.',
    white: 'You showed up and so did the cows. Silver caps are worth one point, gold two.',
  }[colour];
  $('week').innerHTML = caps.map(cap).join('');
  $('onward').textContent = `Start week ${week + 2}`;
}
