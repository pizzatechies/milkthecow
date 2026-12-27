import test from 'node:test';
import assert from 'node:assert/strict';
import { Sound } from '../src/audio.js';

const file = (status, size = 8) => async () => ({ status, ok: status >= 200 && status < 300, arrayBuffer: async () => new ArrayBuffer(size) });
const listen = async (fetch) => {
  const was = globalThis.fetch, warn = console.warn;
  globalThis.fetch = fetch;
  console.warn = () => {};
  try {
    const sound = new Sound();
    sound.ctx = { decodeAudioData: async (bytes) => ({ size: bytes.byteLength }) };
    const files = await Promise.allSettled(sound.files);
    return { record: await sound.record('daisy').catch(() => null), files: files.filter((f) => f.status === 'fulfilled').length, of: files.length };
  } finally { globalThis.fetch = was; console.warn = warn; }
};

// The iPhone app is handed sound files by the phone, not by a web server, and they come with no status: 0, not 200.
test('songs, moos and milk are heard in the iPhone app', async () => {
  const got = await listen(file(0));
  assert.deepEqual(got.record, { size: 8 });
  assert.equal(got.files, got.of);
});

test('a missing or empty sound file is left out', async () => {
  for (const fetch of [file(404), file(0, 0)]) assert.deepEqual(await listen(fetch).then((g) => [g.record, g.files]), [null, 0]);
});
