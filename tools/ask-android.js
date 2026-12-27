// Talks to the game inside a debug build on a connected Android phone: taps through to the first
// cow with real touches and reports what the game did, including errors a release build hides.
import { execFileSync } from 'node:child_process';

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
const tap = async (id) => {
  const [x, y] = await ask(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(), d = devicePixelRatio;
    return [(r.x + r.width / 2) * d, (r.y + r.height / 2) * d]; })()`);
  adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
};
const say = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);

say('page', await ask('({ size: [innerWidth, innerHeight, devicePixelRatio], shadows: __game.shadows, screen: __game.screen })'));
say('frames a second', await ask('new Promise((r) => { let k = 0; const t = performance.now(), f = () => { k++; const d = performance.now() - t; d > 5000 ? r(+(k / d * 1000).toFixed(2)) : requestAnimationFrame(f); }; f(); })'));
await tap('start');
const card = await until('card', 25);
say('Start milking opens the day', card);
if (card === 'NO') say('sound', await ask('(() => { const t = performance.now(); try { const c = new AudioContext(), made = performance.now() - t; const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); return { made, rate: c.sampleRate, state: c.state, length: b.length }; } catch (e) { return String(e); } })()'));
else { await tap('go'); say('Let the cows in starts it', await until('play', 25)); }
say('errors', errors.length ? errors : 'none');
process.exit(card === 'NO' || errors.length ? 1 : 0);
