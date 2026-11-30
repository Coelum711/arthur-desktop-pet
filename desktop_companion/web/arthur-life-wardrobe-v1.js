// What he wears on his own (standalone: no real Arthur deciding). His clothes follow
// long states -- the season times where he is (asleep, at home, in the garden, in the
// kitchen, out, out in the rain) -- not every activity: when the state changes he
// picks from that state's wardrobe by weight, and keeps it on; now and then (every
// few hours) he changes his mind within the same state. Her menu choice still wins.
//
// Only switched on when the local server says his day is the standalone schedule
// (GET /api/life); with the real Arthur behind the status, his own choice stands.
(function (global) {
  'use strict';

  const KEY = 'arthur.lifeWardrobe.v1';
  const REDRESS_MIN_H = 4, REDRESS_MAX_H = 8;

  // null = the plain automatic look (homewear by day, pyjamas at night).
  const WARDROBES = {
    home:    {any: {auto: 1}, spring: {auto: 3, cardigan: 1}, summer: {auto: 2, summer: 1},
              autumn: {auto: 3, cardigan: 1.2}, festive: {auto: 3, jumper: 1}},
    kitchen: {any: {auto: 1}},
    garden:  {any: {garden: 1}, winter: {garden: 3, barbour: 1}},
    gardenRain: {any: {raincoat: 2, garden: 1, barbour: 1}},
    out: {
      winter: {coat: 5, barbour: 2, tweed: 1.5, trench: 1, city: 1},
      spring: {cardigan: 3, tweed: 3, trench: 2.5, barbour: 2, city: 1.5, coat: 1},
      summer: {summer: 6, tweed: 2, city: 2, barbour: .5},
      autumn: {trench: 3, cardigan: 2.5, tweed: 2.5, barbour: 2.5, coat: 2, city: 1},
      festive: {jumper: 2},           // added on top of winter in the Christmas weeks
    },
    outRain: {any: {raincoat: 4, trench: 1.5, barbour: 1.5}},
    outSnow: {any: {coat: 4, barbour: 1}},
  };
  // Where he's going tips it a little: smarter for the pub and museums, sturdier
  // for markets and walks.
  const OUTING_TILT = {
    pub: {city: 1.6, tweed: 1.3, barbour: .7, summer: .8},
    museum: {city: 1.5, tweed: 1.4},
    market: {barbour: 1.5, coat: 1.1, city: .6, cardigan: 1.2},
    walking: {barbour: 1.5, tweed: 1.1, city: .6},
    park: {barbour: 1.4, tweed: 1.2, city: .7},
  };

  function season(d) {
    const m = d.getMonth();
    return m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn';
  }
  function festive(d) { return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6); }

  // The long state he's in, from the status document's safe facts.
  function stateOf(arthur, d) {
    const act = arthur.activity || {};
    if (arthur.availability === 'sleeping' || arthur.pose === 'sleeping' || act.type === 'sleep' || act.key === 'sleeping') return 'sleep';
    const sky = arthur.weather && arthur.weather.sky;
    if (['outdoors', 'transit', 'hotel'].includes(arthur.place)) {
      return sky === 'rain' ? 'outRain' : sky === 'snow' ? 'outSnow' : 'out';
    }
    if (act.detail === 'garden') return sky === 'rain' ? 'gardenRain' : 'garden';
    if (act.detail === 'cooking') return 'kitchen';
    return 'home';
  }

  function weightsFor(state, arthur, d) {
    const s = season(d), w = WARDROBES[state];
    if (!w) return null;
    let table = Object.assign({}, w[s] || w.any || {});
    if (festive(d) && (state === 'home' ? w.festive : state === 'out' && s === 'winter')) {
      for (const [k, v] of Object.entries(state === 'home' ? w.festive : WARDROBES.out.festive)) table[k] = state === 'home' ? v : (table[k] || 0) + v;
    }
    const tilt = state === 'out' ? OUTING_TILT[(arthur.activity || {}).detail] : null;
    if (tilt) for (const k of Object.keys(table)) table[k] *= tilt[k] || 1;
    return table;
  }

  function pick(table, rnd) {
    const entries = Object.entries(table).filter(([, v]) => v > 0);
    let total = entries.reduce((a, [, v]) => a + v, 0), r = rnd() * total;
    for (const [k, v] of entries) { if ((r -= v) < 0) return k; }
    return entries.length ? entries[entries.length - 1][0] : 'auto';
  }

  function load(storage) {
    try { return JSON.parse(storage.getItem(KEY) || 'null') || {}; } catch (_e) { return {}; }
  }
  function save(storage, v) { try { storage.setItem(KEY, JSON.stringify(v)); } catch (_e) { /* private mode */ } }

  function create({storage = global.localStorage, rnd = Math.random, now = () => new Date(), log = null} = {}) {
    let memo = load(storage);
    return {
      // The outfit for this status (null = the plain automatic look).
      dress(arthur) {
        const d = now(), state = stateOf(arthur, d);
        if (state === 'sleep') return null;
        const key = `${season(d)}|${state}|${festive(d) ? 'x' : ''}`;
        const t = d.getTime();
        if (memo.key !== key || !memo.until || t >= memo.until) {
          const table = weightsFor(state, arthur, d);
          const next = table ? pick(table, rnd) : 'auto';
          const why = memo.key !== key ? `state ${key}` : 'changed his mind';
          memo = {key, outfit: next, until: t + (REDRESS_MIN_H + rnd() * (REDRESS_MAX_H - REDRESS_MIN_H)) * 3600e3};
          save(storage, memo);
          if (log) log(`wardrobe: ${next} (${why})`);
        }
        return memo.outfit === 'auto' ? null : memo.outfit;
      },
      get current() { return memo; },
    };
  }

  const api = {create, stateOf, season, weightsFor, WARDROBES};
  global.ArthurLifeWardrobe = api;

  // Switch it on once the page is up, if his day is the standalone one.
  if (global.document && global.fetch) {
    const attach = tries => {
      const ns = global.ArthurDesktopCompanion, runtime = ns && ns.runtime;
      if (!runtime) { if (tries < 120) global.setTimeout(() => attach(tries + 1), 500); return; }
      global.fetch('/api/life', {cache: 'no-store'}).then(r => (r.ok ? r.json() : null)).then(info => {
        if (!info || info.standalone !== true) return;
        const wardrobe = create({log: ns.log || null});
        runtime.lifeWardrobe = arthur => wardrobe.dress(arthur);
        ns.lifeWardrobe = wardrobe;
      }).catch(() => {});
    };
    attach(0);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
