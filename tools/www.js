// Gathers just the files the game needs into www/, which the phone apps carry inside them.
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('www/', root);
await rm(out, { recursive: true, force: true });
await mkdir(out);
for (const name of ['index.html', 'style.css', 'icon.png', 'manifest.webmanifest', 'art', 'audio', 'src', 'vendor', 'fonts']) {
  await cp(new URL(name, root), new URL(name, out), { recursive: true });
}
console.log(`Game copied to ${fileURLToPath(out)}`);
