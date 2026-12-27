// The herd, the week and the shop. Data only: change numbers here to retune the game.

// litres  how much she carries
// refill  seconds for an empty teat to fill again (sets her rhythm)
// temper  how hard mistakes land on her mood
// kick    kicks per minute, on days with kicking
// price   coins per litre, relative to ordinary milk
// coat    size, and the colours of what is not on her hide (art/hide-<id>.webp, painted by tools/cow)
export const COWS = {
  daisy: {
    name: 'Daisy', breed: 'Holstein', line: 'Calm as a pond.',
    litres: 6, refill: 0.75, temper: 0.7, kick: 1.5, price: 1,
    coat: { size: 1, tag: '#ffc531', lid: '#1d191a', hair: '#2a2524', brush: '#e6dfd0' },
    voice: 1,
  },
  buttercup: {
    name: 'Buttercup', breed: 'Jersey', line: 'Small cow, quick hands, rich milk.',
    litres: 4.5, refill: 0.52, temper: 0.9, kick: 1.5, price: 1.6,
    coat: { size: 0.92, tag: '#ff6f61', lid: '#221a18', hair: '#8a5c38', brush: '#3a2417' },
    voice: 1.22,
  },
  pepper: {
    name: 'Pepper', breed: 'Belted Galloway', line: 'Watch her back feet.',
    litres: 6, refill: 0.68, temper: 1, kick: 4.5, price: 1.1,
    coat: { size: 0.97, tag: '#7ad15b', lid: '#171415', hair: '#1d1a1a', brush: '#1d1a1a' },
    voice: 1.08,
  },
  doris: {
    name: 'Doris', breed: 'Ayrshire', line: 'Nineteen years old. Will not be hurried.',
    litres: 8, refill: 1.05, temper: 1.1, kick: 1, price: 1,
    coat: { size: 1.05, tag: '#ffc531', lid: '#5a3428', hair: '#8a4426', brush: '#e6dccb' },
    voice: 0.82,
  },
  morag: {
    name: 'Morag', breed: 'Highland', line: 'Cannot see you. Has opinions anyway.',
    litres: 6.5, refill: 0.85, temper: 1.25, kick: 3, price: 1.4,
    coat: { size: 1, tag: '#52b7e8', lid: '#4a2a1a', hair: '#a9602c', hair2: '#74401c', brush: '#a9602c', horns: true, shaggy: true },
    voice: 0.74,
  },
  duchess: {
    name: 'Duchess', breed: 'British White', line: 'Four times county champion.',
    litres: 11, refill: 0.62, temper: 1.35, kick: 3.5, price: 1.5,
    coat: { size: 1.04, tag: '#ffc531', lid: '#171415', hair: '#f1ebdf', brush: '#efe8da', bell: '#ffc531', sash: true },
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
  { id: 'radio', name: 'Long aerial', cost: 34, does: 'The barn radio comes in clear. Moods fade slower.' },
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
