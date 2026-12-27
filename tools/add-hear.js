// Slips tools/hear.js into the simulated iPhone's copy of the game, never into the app people install. What it hears
// goes to the app's own messages, and on to the screen so that a picture shows it too.
//   node tools/add-hear.js ios/App/App/public
import { readFileSync, writeFileSync } from 'node:fs';

const page = `${process.argv[2]}/index.html`, hear = readFileSync(new URL('hear.js', import.meta.url), 'utf8');
writeFileSync(page, readFileSync(page, 'utf8').replace('</body>', () => `<script type="module">
while (window.__game?.screen !== 'title') await new Promise((r) => setTimeout(r, 500));
await new Promise((r) => setTimeout(r, 15000));      // time for a picture of the farm
__game.setLevel(0);
const heard = JSON.stringify(await ${hear.trim()}.catch((e) => ({ ok: false, error: String(e) })), null, 1);
document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:0;z-index:99;margin:0;padding:12px 70px;background:#fff;color:#000;font-size:13px"></pre>');
document.body.lastElementChild.textContent = heard;
console.log('HEARD ' + heard.replace(/\\n */g, ' ') + ' '.repeat(9000));      // the spaces push it out of the phone's print queue
</script></body>`));
