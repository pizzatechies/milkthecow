// The herd, the week and the shop. Data only: change numbers here to retune the game.

// litres  how much she carries
// refill  seconds for an empty teat to fill again (sets her rhythm)
// temper  how hard mistakes land on her mood
// kick    kicks per minute, on days with kicking
// price   coins per litre, relative to ordinary milk
// coat    see cow.js: pattern + colours + build
export const COWS = {
  daisy: {
    name: 'Daisy', breed: 'Holstein', line: 'Calm as a pond.',
    litres: 6, refill: 0.75, temper: 0.7, kick: 1.5, price: 1,
    coat: { pattern: 'patches', a: '#fffbf3', b: '#24232e', seed: 3.1, size: 1, tag: '#ffc531' },
    voice: 1,
  },
  buttercup: {
    name: 'Buttercup', breed: 'Jersey', line: 'Small cow, quick hands, rich milk.',
    litres: 4.5, refill: 0.52, temper: 0.9, kick: 1.5, price: 1.6,
    coat: { pattern: 'jersey', a: '#d9995a', b: '#7a4a2b', seed: 1, size: 0.92, tag: '#ff6f61' },
    voice: 1.22,
  },
  pepper: {
    name: 'Pepper', breed: 'Belted Galloway', line: 'Watch her back feet.',
    litres: 6, refill: 0.68, temper: 1, kick: 4.5, price: 1.1,
    coat: { pattern: 'belt', a: '#fffbf3', b: '#24232e', seed: 5, size: 0.97, tag: '#7ad15b' },
    voice: 1.08,
  },
  doris: {
    name: 'Doris', breed: 'Ayrshire', line: 'Nineteen years old. Will not be hurried.',
    litres: 8, refill: 1.05, temper: 1.1, kick: 1, price: 1,
    coat: { pattern: 'patches', a: '#fbf3e6', b: '#a9482a', seed: 9.4, size: 1.05, tag: '#ffc531' },
    voice: 0.82,
  },
  morag: {
    name: 'Morag', breed: 'Highland', line: 'Cannot see you. Has opinions anyway.',
    litres: 6.5, refill: 0.85, temper: 1.25, kick: 3, price: 1.4,
    coat: { pattern: 'plain', a: '#c96a2b', b: '#a04f1e', seed: 2, size: 1.02, tag: '#52b7e8', horns: true, shaggy: true },
    voice: 0.74,
  },
  duchess: {
    name: 'Duchess', breed: 'British White', line: 'Four times county champion.',
    litres: 11, refill: 0.62, temper: 1.35, kick: 3.5, price: 1.5,
    coat: { pattern: 'points', a: '#fffaf0', b: '#2b2a33', seed: 7, size: 1.08, tag: '#ffc531', bell: '#ffc531', sash: true },
    voice: 0.92,
  },
};

export const DAYS = [
  {
    name: 'Monday', cows: ['daisy', 'buttercup'], seconds: 70, quota: 7,
    note: 'Two cows this morning. Fill the churn before the milk truck reaches the gate.',
  },
  {
    name: 'Tuesday', cows: ['daisy', 'pepper', 'buttercup'], seconds: 84, quota: 11, kicks: true,
    note: 'Pepper kicks. When a hoof comes up, pull the pail away.',
  },
  {
    name: 'Wednesday', cows: ['buttercup', 'doris', 'pepper'], seconds: 94, quota: 12.5, kicks: true, cat: true,
    note: 'The barn cat has heard there is milk going.',
  },
  {
    name: 'Thursday', cows: ['daisy', 'morag', 'doris'], seconds: 104, quota: 14, kicks: true, flies: true,
    note: 'Warm day, so there are flies. Shoo them before she loses her temper.',
  },
  {
    name: 'Friday', cows: ['pepper', 'buttercup', 'morag', 'daisy'], seconds: 98, quota: 16, kicks: true, flies: true, cat: true,
    note: 'Four cows and a hungry cat.',
  },
  {
    name: 'Saturday', cows: ['doris', 'pepper', 'daisy', 'morag'], seconds: 118, quota: 18.5, kicks: true, flies: true, cat: true,
    note: 'The dairy wants extra for the fair.',
  },
  {
    name: 'Sunday', cows: ['buttercup', 'morag', 'daisy', 'duchess'], seconds: 116, quota: 20, kicks: true, flies: true, cat: true,
    note: 'Fair day. Duchess goes last, and the judges are watching.',
  },
];

export const UPGRADES = [
  { id: 'balm', name: 'Udder balm', cost: 16, does: 'Every cow starts out happier.' },
  { id: 'bumps', name: 'Speed bumps', cost: 22, does: 'The milk truck takes 15 seconds longer.' },
  { id: 'pail', name: 'Deep pail', cost: 28, does: 'A kick spills far less.' },
  { id: 'radio', name: 'Barn radio', cost: 34, does: 'Plays in time with each cow. Moods fade slower.' },
  { id: 'ribbon', name: 'Fly paper', cost: 38, does: 'Half as many flies.' },
  { id: 'gloves', name: 'Good gloves', cost: 48, does: 'A fifth more milk in every pull.' },
  { id: 'clover', name: 'Clover hay', cost: 56, does: 'Every cow carries a fifth more milk.' },
];

// The plan for day n (0 is the first Monday). Each new week asks for a little more.
export function dayPlan(n) {
  const day = DAYS[n % DAYS.length];
  const week = Math.floor(n / DAYS.length);
  return {
    kicks: false, cat: false, flies: false,
    ...day,
    week,
    quota: Math.round(day.quota * (1 + 0.12 * week) * 2) / 2,
    temper: 1 + 0.15 * week,
  };
}
