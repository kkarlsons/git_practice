// Headless balance check: node tools/sim-test.js
require('../js/data.js');
require('../js/sim.js');
require('../js/events.js');
const FL = globalThis.FL;

const strategies = {
  // Never touch anything. Events pick the first option.
  idle: () => {},
  // Treat the Tail and First Class more evenly. Keep the engine crewed.
  fair: (s) => {
    if (s.day === 1) {
      s.classes.tail.ration = 2;
      s.classes.tail.heat = 1;
      s.classes.first.ration = 3;
      s.classes.first.heat = 1;
      FL.setJob(s, 'engine', 18);
    }
  },
  // React to the numbers each day.
  adaptive: (s) => {
    const e = FL.computeEconomy(s);
    const C = s.classes;
    C.tail.ration = s.res.food > 400 ? 2 : 1;
    C.tail.heat = 1;
    C.first.ration = 3;
    C.first.heat = C.first.mood < 45 ? 2 : 1;
    s.throttle = e.segment.motive > 1.3 ? 0 : s.res.power > 200 ? 2 : 1;
    s.security = C.tail.unrest > 60 ? 2 : 1;
    if (s.res.water < 300) { FL.setJob(s, 'security', s.jobs.security - 2); FL.setJob(s, 'water', s.jobs.water + 2); }
    if (s.res.food < 300) FL.setJob(s, 'greenhouse', s.jobs.greenhouse + 3);
    FL.setJob(s, 'engine', 20);
    if (s.res.parts > 160 && C.tail.pop > FL.housingCap(s, 'tail')) FL.buildCar(s, 'tail');
  },
};

function play(name, seed, chooser) {
  const s = FL.newGame(seed);
  let guard = 0;
  while (!s.over && guard++ < 400) {
    if (s.pendingEvent) {
      const ev = FL.getEvent(s);
      let idx = chooser === 'random' ? Math.floor(Math.random() * ev.options.length) : 0;
      if (ev.options[idx].req && !ev.options[idx].req(s, s.pendingEvent)) idx = ev.options.findIndex((o) => !o.req || o.req(s, s.pendingEvent));
      FL.resolveEvent(s, idx);
      continue;
    }
    strategies[name](s);
    FL.step(s);
  }
  return { day: s.day, km: Math.round(s.distance), pop: FL.totalPop(s), result: s.over ? s.over.title : 'timeout', ups: s.uprisings };
}

for (const name of Object.keys(strategies)) {
  const tally = {};
  let days = 0, km = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const r = play(name, 1000 + i, 'random');
    tally[r.result] = (tally[r.result] || 0) + 1;
    days += r.day;
    km += r.km;
  }
  console.log(name.padEnd(9), 'avg day', (days / N).toFixed(1), 'avg km', Math.round(km / N), JSON.stringify(tally));
}
const verbose = play(process.argv[2] || 'adaptive', 42, 'random');
console.log('sample', verbose);
