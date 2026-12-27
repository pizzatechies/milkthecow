// Talks to the game inside a debug build on a connected Android phone: taps through to the first
// cow with real touches and reports what the game did, including errors a release build hides.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8' }).trim();
const nap = (s) => new Promise((r) => setTimeout(r, s * 1000));
const pid = adb('shell', 'pidof', 'com.pizzatechies.milkthecow');
adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
const [page] = await (await fetch('http://localhost:9222/json')).json();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });

let n = 0;
const waiting = new Map(), errors = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  waiting.get(m.id)?.(m);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((x) => x.value ?? x.description).join(' '));
};
const send = (method, params = {}) => new Promise((ok) => { waiting.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
const ask = async (expression, limit = 20) => {
  const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), nap(limit)]);
  return r ? r.result.result.value ?? r.result.exceptionDetails?.exception?.description : `no answer in ${limit}s`;
};
await send('Runtime.enable');

const until = async (screen, limit) => {
  const t = Date.now();
  while (Date.now() - t < limit * 1000) { if (await ask('__game.screen') === screen) return `yes, after ${((Date.now() - t) / 1000).toFixed(1)}s`; await nap(0.5); }
  return 'NO';
};
const say = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

// Where things are on the glass, held sideways. The page can start beside a strip for the camera.
const long = Math.max(...adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/).slice(1).map(Number));
const strip = long - await ask('innerWidth * devicePixelRatio');
const spot = (find) => ask(`(() => { const r = document.querySelector('${find}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, d: devicePixelRatio }; })()`);
const glass = ({ x, y, d }) => [String(Math.round(x * d + strip)), String(Math.round(y * d))];

await ask(`(() => { window.__seen = []; const t0 = performance.now();
  for (const k of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'contextmenu', 'click'])
    addEventListener(k, (e) => __seen.push([k, e.target.id || e.target.className || e.target.nodeName, Math.round(performance.now() - t0), Math.round(e.timeStamp - t0)].join(' ')), { capture: true, passive: true }); })()`);
const seen = () => ask('__seen.splice(0)');

// Three ways to press a button, from a real touch to none at all, to show where one gets lost.
async function press(find, screen) {
  const at = await spot(find);
  const ways = {
    'a touch on the glass': () => adb('shell', 'input', 'tap', ...glass(at)),
    'a touch given to the page': async () => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    'a click from code': () => ask(`document.querySelector('${find}').click()`),
  };
  for (const [name, act] of Object.entries(ways)) {
    const t = Date.now();
    await act();
    const took = Date.now() - t, answer = await until(screen, 12);
    say(`${find} by ${name}`, `${answer} (sent in ${took}ms) ${JSON.stringify(await seen())}`);
    if (answer !== 'NO') return name === 'a touch on the glass';
  }
  return false;
}

say('page', await ask('({ size: [innerWidth, innerHeight, devicePixelRatio], shadows: __game.shadows, screen: __game.screen })'));
say('strip beside the camera', strip);
say('frames a second', await ask('new Promise((r) => { let k = 0; const t = performance.now(), f = () => { k++; const d = performance.now() - t; d > 5000 ? r(+(k / d * 1000).toFixed(2)) : requestAnimationFrame(f); }; f(); })'));
const heard = await ask(readFileSync(new URL('hear.js', import.meta.url), 'utf8'), 150);
say('heard', heard);
const opened = await press('#start', 'card');
const started = await press('#go', 'play');
let milked = false;
for (let i = 0; i < 40 && await ask('__game.morning?.phase') !== 'milking'; i++) await nap(1);
await seen();
const pad = glass(await spot('.pad.left'));
adb('shell', 'input', 'swipe', ...pad, ...pad, '15000');      // the simulated phone can take 5 s over one picture
const litres = await ask('__game.morning.litres ?? __game.morning.pail');
say('milk after one long squeeze', `${litres} ${JSON.stringify(await seen())}`);
milked = litres > 0;
const real = errors.filter((e) => !String(e).startsWith('Error injecting safe area CSS')); // the wrapper, before the page exists
say('errors', real.length ? real : 'none');
process.exit(opened && started && milked && heard.ok && !real.length ? 0 : 1);
