// node desktop_companion/web/test_life_wardrobe.js
'use strict';
const assert = require('assert');
const W = require('./arthur-life-wardrobe-v1.js');

const memStore = () => { const m = {}; return {getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }}; };
const doc = (place, detail, sky = 'cloud', extra = {}) => Object.assign({availability: 'awake', pose: 'awake', place,
  activity: {key: 'x', type: place === 'home' ? 'home' : 'outdoors', detail}, weather: {sky, temp: 'mild'}}, extra);
const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };

// Long states.
const jan = new Date(2026, 0, 20, 12), jul = new Date(2026, 6, 10, 12), dec = new Date(2026, 11, 10, 12);
assert.strictEqual(W.stateOf({availability: 'sleeping', activity: {}}, jan), 'sleep');
assert.strictEqual(W.stateOf(doc('outdoors', 'pub', 'rain'), jan), 'outRain');
assert.strictEqual(W.stateOf(doc('home', 'garden', 'rain'), jan), 'gardenRain');
assert.strictEqual(W.stateOf(doc('home', 'cooking'), jan), 'kitchen');
assert.strictEqual(W.stateOf(doc('home', 'reading'), jan), 'home');
assert.deepStrictEqual([0, 3, 6, 9, 11].map(m => W.season(new Date(2026, m, 5))), ['winter', 'spring', 'summer', 'autumn', 'winter']);

// Seasons: no overcoat in a summer table, the Christmas jumper only in the festive weeks.
assert.ok(!('coat' in W.weightsFor('out', doc('outdoors', 'walking'), jul)));
assert.ok('summer' in W.weightsFor('out', doc('outdoors', 'walking'), jul));
assert.ok('cardigan' in W.weightsFor('out', doc('outdoors', 'walking'), new Date(2026, 3, 10)));
assert.ok('jumper' in W.weightsFor('out', doc('outdoors', 'walking'), dec));
assert.ok(!('jumper' in W.weightsFor('out', doc('outdoors', 'walking'), jan)));
assert.ok('jumper' in W.weightsFor('home', doc('home', 'reading'), dec));

// Asleep, at home, cooking: the plain automatic look (null).
{
  const w = W.create({storage: memStore(), rnd: seq([0]), now: () => jan});
  assert.strictEqual(w.dress({availability: 'sleeping', activity: {}}), null);
  assert.strictEqual(w.dress(doc('home', 'reading')), null);
  assert.strictEqual(w.dress(doc('home', 'cooking')), null);
}

// Kept while the state lasts (a walk turning into a museum is one outing), re-picked
// when it changes, and again after some hours in the same state.
{
  let t = new Date(2026, 9, 10, 9);
  const store = memStore();
  const w = W.create({storage: store, rnd: seq([.99, 0, 0, 0]), now: () => t});
  const first = w.dress(doc('outdoors', 'walking'));
  t = new Date(2026, 9, 10, 10);
  assert.strictEqual(w.dress(doc('outdoors', 'museum')), first);
  // Survives a restart.
  assert.strictEqual(W.create({storage: store, rnd: seq([0]), now: () => t}).dress(doc('outdoors', 'museum')), first);
  t = new Date(2026, 9, 10, 11);
  assert.strictEqual(w.dress(doc('home', 'reading')), null);
  assert.strictEqual(w.current.key, 'autumn|home|');
  const until = w.current.until;
  t = new Date(until + 1000);
  w.dress(doc('home', 'reading'));
  assert.ok(w.current.until > until, 'changes his mind after a few hours');
}

// The rain decides outdoors.
{
  const w = W.create({storage: memStore(), rnd: seq([0]), now: () => jul});
  assert.strictEqual(w.dress(doc('outdoors', 'park', 'rain')), 'raincoat');
}

console.log('life wardrobe tests passed');
