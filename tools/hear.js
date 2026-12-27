// Listens to the game from inside the page, wherever it is running, and says what it hears. The phone tests run
// this in the real apps, because sound files reach the page differently there than from a web server.
(async () => {
  const nap = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const { sound, tune } = __game, heard = { files: {} };
  for (const f of ['art/cow.json', 'audio/moo1.wav', 'audio/songs/daisy.mp3']) {
    heard.files[f] = await fetch(f).then(async (r) => `status ${r.status}, ok ${r.ok}, ${(await r.arrayBuffer()).byteLength} bytes`).catch(String);
  }
  sound.start();
  const c = sound.ctx;
  for (let i = 0; i < 60 && Object.keys(sound.clips).length < sound.files.length; i++) await nap(0.5);
  heard.clips = `${Object.keys(sound.clips).length} of ${sound.files.length}`;
  heard.clock = c.state;

  const ear = c.createAnalyser(), wave = new Float32Array(ear.fftSize = 8192);
  const listen = async (s) => {
    const from = c.currentTime, loud = [];
    for (let i = 0; i < s * 8 && c.currentTime < from + s; i++) {
      await nap(0.25);
      ear.getFloatTimeDomainData(wave);
      loud.push(Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length));
    }
    return +(20 * Math.log10(loud.sort((a, b) => a - b)[loud.length >> 1] + 1e-6)).toFixed(1);      // the middling loudness, in dB
  };
  // Tune through Radio Moo to Human FM with the station's own button.
  if (__game.save.station === null) tune(1);
  for (let i = 0; i < 40 && !sound.radio.level; i++) await nap(0.25);
  sound.radio.level.connect(ear);
  await nap(4);
  heard.moo = [sound.radio.now?.name, await listen(6)];
  for (let i = 0; i < 9 && sound.radio.now?.name !== 'Human FM'; i++) { tune(1); await nap(0.3); }
  for (let i = 0; i < 120 && !sound.radio.deck?.source; i++) await nap(0.5);
  heard.record = sound.radio.deck?.source ? `playing, ${sound.radio.deck.length.toFixed(0)} s long` : 'never started';
  await nap(4);
  heard.human = [sound.radio.now?.name, await listen(10)];
  heard.clock += `, then ${c.state} at ${c.currentTime.toFixed(1)} s`;
  heard.ok = Object.keys(sound.clips).length === sound.files.length && !!sound.radio.deck?.source && heard.human[1] > -45;
  return heard;
})()
