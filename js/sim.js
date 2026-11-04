/* FROSTLINE — simulation core. Pure state + rules, no DOM. */
(function () {
  const FL = (globalThis.FL = globalThis.FL || {});

  // ---------- utilities ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  FL.clamp = clamp;

  // Mulberry32 with the state kept on the save so games are reproducible.
  function rand(s) {
    let t = (s.seed = (s.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // Random rounding: 2.3 becomes 2 (70%) or 3 (30%).
  function rr(s, x) {
    if (x <= 0) return 0;
    const f = Math.floor(x);
    return f + (rand(s) < x - f ? 1 : 0);
  }

  const LOWER = ['tail', 'third', 'second'];
  const WORKERS = ['tail', 'third'];

  function targets(t) {
    if (t === 'all') return FL.CLASSES;
    if (t === 'lower') return LOWER;
    if (t === 'workers') return WORKERS;
    return [t];
  }

  function carFactor(cond) {
    return cond <= 0 ? 0 : Math.min(1, 0.3 + cond / 70);
  }
  FL.carFactor = carFactor;

  function carsOf(s, type) {
    return s.cars.filter((c) => c.type === type);
  }
  function typeFactor(s, type) {
    const cs = carsOf(s, type);
    if (!cs.length) return 0;
    return cs.reduce((a, c) => a + carFactor(c.cond), 0) / cs.length;
  }
  function totalPop(s) {
    return FL.CLASSES.reduce((a, c) => a + s.classes[c].pop, 0);
  }
  FL.totalPop = totalPop;

  function workforce(s) {
    return FL.CLASSES.reduce((a, c) => a + Math.floor(s.classes[c].pop * FL.CLASS_INFO[c].workShare), 0);
  }
  FL.workforce = workforce;

  function jobCap(s, job) {
    const type = FL.JOBS[job].car;
    return carsOf(s, type).reduce((a, c) => a + (c.cond > 0 ? FL.CAR_TYPES[type].jobCap : 0), 0);
  }
  FL.jobCap = jobCap;

  function housingCap(s, cls) {
    return s.cars.reduce((a, c) => {
      const t = FL.CAR_TYPES[c.type];
      if (t.cls !== cls) return a;
      return a + (c.cond > 0 ? t.cap : t.cap * 0.5);
    }, 0);
  }
  FL.housingCap = housingCap;

  function seg(s) {
    return FL.ROUTE[segIndexAt(s.distance)];
  }
  function segIndexAt(d) {
    let acc = 0;
    for (let i = 0; i < FL.ROUTE.length; i++) {
      acc += FL.ROUTE[i].len;
      if (d < acc) return i;
    }
    return FL.ROUTE.length - 1;
  }
  FL.segIndexAt = segIndexAt;
  FL.currentSegment = seg;

  function log(s, text, kind) {
    s.log.push({ day: s.day, text, kind: kind || 'info' });
    if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
  }
  FL.log = log;

  // ---------- new game ----------
  FL.newGame = function (seed) {
    if (seed == null) seed = (Date.now() ^ (Math.random() * 1e9)) | 0;
    const s = {
      version: 1,
      seed: seed | 0,
      startSeed: seed | 0,
      day: 1,
      distance: 0,
      speed: 70,
      stalledDays: 0,
      res: { food: 900, water: 700, power: 250, parts: 50 },
      classes: {
        tail: { pop: 110, mood: 35, unrest: 30, ration: 1, heat: 0 },
        third: { pop: 80, mood: 48, unrest: 10, ration: 2, heat: 1 },
        second: { pop: 45, mood: 58, unrest: 0, ration: 2, heat: 1 },
        first: { pop: 20, mood: 72, unrest: 0, ration: 3, heat: 2 },
      },
      jobs: { greenhouse: 35, water: 21, engine: 15, workshop: 12, security: 14 },
      throttle: 1,
      security: 1,
      autoRepair: true,
      cars: [],
      nextCarId: 1,
      mods: [],
      flags: { starving: {}, thirsty: {} },
      log: [],
      pendingEvent: null,
      queue: [],
      lastEventDay: 1,
      segIndex: 0,
      uprisings: 0,
      deaths: 0,
      births: 0,
      eventsSeen: {},
      over: null,
    };
    const start = [
      ['engine', 85], ['first', 90], ['greenhouse', 75], ['second', 80], ['water', 70], ['infirmary', 65],
      ['workshop', 72], ['armory', 80], ['third', 68], ['vats', 66], ['tail', 50], ['tail', 45],
    ];
    for (const [type, cond] of start) s.cars.push({ id: s.nextCarId++, type, cond });
    log(s, 'You take command of the Frostline. 255 souls aboard. 6,000 km to Halvard Terminus.', 'good');
    log(s, 'The last Conductor left the Tail on short rations and the heat turned down. They are restless.', 'warn');
    return s;
  };

  // ---------- economy (deterministic preview of one day) ----------
  FL.computeEconomy = function (s) {
    const e = {};
    const g = seg(s);
    const C = s.classes;
    e.segment = g;
    e.pop = totalPop(s);
    e.workforce = workforce(s);

    // Labour
    e.assigned = {};
    e.jobCap = {};
    let totalAssigned = 0;
    for (const j of FL.JOB_ORDER) {
      e.jobCap[j] = jobCap(s, j);
      e.assigned[j] = Math.min(s.jobs[j], e.jobCap[j]);
      totalAssigned += e.assigned[j];
    }
    e.totalAssigned = totalAssigned;
    e.idle = Math.max(0, e.workforce - totalAssigned);
    e.intensity = e.workforce > 0 ? totalAssigned / e.workforce : 1;

    // Productivity from morale
    const wp = C.tail.pop + C.third.pop;
    const workerMood = wp > 0 ? (C.tail.mood * C.tail.pop + C.third.mood * C.third.pop) / wp : 0;
    e.workerF = 0.7 + (0.6 * workerMood) / 100;
    e.adminF = C.second.pop > 0 ? 0.85 + (0.3 * C.second.mood) / 100 : 0.8;
    e.prodF = e.workerF * e.adminF;

    // Power
    const engine = carsOf(s, 'engine')[0];
    const engCond = engine ? engine.cond : 0;
    e.crewF = Math.min(1, 0.35 + (0.65 * e.assigned.engine) / 20);
    e.output = FL.ENGINE_BASE * (engCond > 0 ? 0.5 + (0.5 * engCond) / 100 : 0.2) * e.crewF;

    let heating = 0;
    for (const car of s.cars) {
      const t = FL.CAR_TYPES[car.type];
      heating += t.cls ? FL.HEAT[C[t.cls].heat].cost : t.heat || 0;
    }
    // The world gets colder the further the train travels.
    e.coldF = 1 + (0.35 * s.distance) / FL.ROUTE_TOTAL;
    e.heating = heating * g.heat * e.coldF;
    e.lamps = e.assigned.greenhouse * 0.6;
    e.pumps = e.assigned.water * 1.5;
    e.lifeDemand = e.heating + e.lamps + e.pumps;

    e.mass = s.cars.reduce((a, c) => a + FL.CAR_TYPES[c.type].weight, 0) + e.pop * 0.08;
    e.motiveFull = e.mass * g.motive * FL.MOTIVE_K;
    const th = FL.THROTTLE[s.throttle];
    e.motiveDemand = e.motiveFull * th.mult;

    let avail = e.output + s.res.power;
    e.lifeMet = e.lifeDemand > 0 ? Math.min(1, avail / e.lifeDemand) : 1;
    avail -= e.lifeDemand * e.lifeMet;
    e.motiveMet = Math.max(0, Math.min(e.motiveDemand, avail));
    avail -= e.motiveMet;
    e.batteryAfter = Math.min(FL.BATTERY_CAP, Math.max(0, avail));
    e.powerDelta = e.batteryAfter - s.res.power;
    e.speedTarget = (FL.MAX_SPEED * e.motiveMet) / e.motiveFull;
    e.speedNext = s.speed + (e.speedTarget - s.speed) * 0.5;

    // Production
    e.foodProd =
      e.assigned.greenhouse * 4 * typeFactor(s, 'greenhouse') * e.prodF * e.lifeMet +
      carsOf(s, 'vats').reduce((a, c) => a + FL.CAR_TYPES.vats.food * carFactor(c.cond), 0);
    e.waterProd = e.assigned.water * 10 * typeFactor(s, 'water') * e.prodF * e.lifeMet;
    e.partsProd = e.assigned.workshop * 0.45 * typeFactor(s, 'workshop') * e.prodF;

    // Consumption
    e.foodNeedBy = {};
    e.foodNeed = 0;
    for (const c of FL.CLASSES) {
      e.foodNeedBy[c] = C[c].pop * FL.RATIONS[C[c].ration].mult;
      e.foodNeed += e.foodNeedBy[c];
    }
    e.waterNeed = e.pop * 0.8;
    e.foodDelta = e.foodProd - e.foodNeed;
    e.waterDelta = e.waterProd - e.waterNeed;

    // Security
    e.loyalty = clamp(C.first.mood / 50, 0.3, 1.2);
    const lowerPop = LOWER.reduce((a, c) => a + C[c].pop, 0);
    const guards = e.assigned.security * typeFactor(s, 'armory');
    e.suppression = lowerPop > 0 ? (guards / (lowerPop / 10)) * 3 * FL.SECURITY[s.security].supp * e.loyalty : 0;

    // Moods
    e.mood = {};
    e.moodTarget = {};
    e.unrestDelta = {};
    const treat = (c) => C[c].ration + C[c].heat;
    const sec = FL.SECURITY[s.security];
    for (const c of FL.CLASSES) {
      const info = FL.CLASS_INFO[c];
      const k = C[c];
      const items = [['Baseline', info.baseMood]];
      items.push(['Rations: ' + FL.RATIONS[k.ration].name, FL.RATION_MOOD[c][k.ration]]);
      items.push(['Heat: ' + FL.HEAT[k.heat].name, FL.HEAT_MOOD[c][k.heat]]);
      if (c !== 'first') {
        const gap = treat('first') - treat(c);
        if (gap > 1) items.push(['Inequality with First Class', -(gap - 1) * info.ineqWeight]);
      } else if (treat('tail') >= treat('first')) {
        items.push(['Indignation: Tail treated as equals', -12]);
      }
      const cap = housingCap(s, c);
      if (k.pop > 0) {
        if (cap <= 0) items.push(['No housing', -30]);
        else if (k.pop > cap) items.push(['Overcrowding', -Math.round((k.pop / cap - 1) * 60)]);
      }
      if (WORKERS.includes(c)) {
        if (e.intensity > 0.9) items.push(['Overworked', -8]);
        else if (e.intensity < 0.75) items.push(['Rest shifts', 3]);
      }
      if (c === 'first') {
        if (sec.firstMood) items.push(['Security: ' + sec.name, sec.firstMood]);
      } else if (sec.lowerMood) items.push(['Security: ' + sec.name, sec.lowerMood]);
      if (s.speed < 30) items.push(['The train is crawling', c === 'first' ? -10 : -6]);
      if (e.lifeMet < 1) items.push(['Freezing: life support short', -Math.round((1 - e.lifeMet) * 40)]);
      if (s.flags.starving[c]) items.push(['Starvation', -30]);
      if (s.flags.thirsty[c]) items.push(['Thirst', -35]);
      const modSum = {};
      for (const m of s.mods) {
        if (targets(m.target).includes(c)) modSum[m.label] = (modSum[m.label] || 0) + m.value;
      }
      for (const label in modSum) items.push([label, modSum[label]]);
      const target = clamp(items.reduce((a, it) => a + it[1], 0), 0, 100);
      e.mood[c] = items;
      e.moodTarget[c] = target;
      const next = k.mood + (target - k.mood) * 0.3;
      if (c !== 'first') {
        const d = next < 35 ? (35 - next) * 0.45 : -(next - 35) * 0.15;
        e.unrestDelta[c] = d - e.suppression;
      }
    }
    return e;
  };

  // ---------- helpers used by events and actions ----------
  const H = (FL.H = {
    rand,
    rr,
    chance: (s, p) => rand(s) < p,
    int: (s, a, b) => a + Math.floor(rand(s) * (b - a + 1)),
    pick: (s, arr) => arr[Math.floor(rand(s) * arr.length)],
    mood(s, t, v) {
      for (const c of targets(t)) s.classes[c].mood = clamp(s.classes[c].mood + v, 0, 100);
    },
    mod(s, t, v, days, label) {
      s.mods.push({ target: t, value: v, days, label });
    },
    unrest(s, t, v) {
      for (const c of targets(t)) if (c !== 'first') s.classes[c].unrest = clamp(s.classes[c].unrest + v, 0, 100);
    },
    res(s, key, v) {
      s.res[key] = Math.max(0, s.res[key] + v);
      if (key === 'power') s.res.power = Math.min(FL.BATTERY_CAP, s.res.power);
    },
    kill(s, cls, n) {
      n = Math.max(0, Math.min(s.classes[cls].pop, Math.round(n)));
      s.classes[cls].pop -= n;
      s.deaths += n;
      return n;
    },
    addPop(s, cls, n) {
      s.classes[cls].pop += n;
    },
    hasCar: (s, type) => carsOf(s, type).some((c) => c.cond > 0),
    carOf: (s, type) => carsOf(s, type)[0],
    damage(s, type, amount) {
      let pool;
      if (type === 'random') pool = s.cars;
      else if (type === 'randomNonEngine') pool = s.cars.filter((c) => c.type !== 'engine');
      else pool = carsOf(s, type);
      if (!pool.length) return null;
      const car = H.pick(s, pool);
      damageCar(s, car, amount);
      return car;
    },
    addCar(s, type, cond) {
      if (s.cars.length >= FL.MAX_CARS) return false;
      s.cars.push({ id: s.nextCarId++, type, cond });
      sortCars(s);
      return true;
    },
    infirmaryF: (s) => (H.hasCar(s, 'infirmary') ? 1 - 0.5 * typeFactor(s, 'infirmary') : 1),
    typeFactor,
  });

  function sortCars(s) {
    s.cars.sort((a, b) => FL.CAR_ORDER.indexOf(a.type) - FL.CAR_ORDER.indexOf(b.type) || a.id - b.id);
  }

  function damageCar(s, car, amount) {
    const before = car.cond;
    car.cond = clamp(car.cond - amount, 0, 100);
    if (before > 0 && car.cond <= 0) carBroke(s, car);
  }

  function carBroke(s, car) {
    const t = FL.CAR_TYPES[car.type];
    if (car.type === 'engine') {
      log(s, 'THE ENGINE HAS FAILED. It limps on at a fraction of its power. Repair it immediately!', 'bad');
      return;
    }
    if (t.cls) {
      const dead = H.kill(s, t.cls, rr(s, s.classes[t.cls].pop * 0.03));
      H.mod(s, t.cls, -15, 5, 'Hull breach');
      log(s, `${t.name} has breached! Frost pours in. ${dead} dead in ${FL.CLASS_INFO[t.cls].name}.`, 'bad');
    } else {
      log(s, `${t.name} has broken down and stopped working. Repair it.`, 'bad');
    }
  }

  // ---------- player actions ----------
  FL.REPAIR_COST = 10;
  FL.repairCar = function (s, id) {
    const car = s.cars.find((c) => c.id === id);
    if (!car || car.cond >= 100 || s.res.parts < FL.REPAIR_COST) return false;
    s.res.parts -= FL.REPAIR_COST;
    car.cond = Math.min(100, car.cond + (car.type === 'engine' ? 15 : 25));
    return true;
  };

  FL.canBuild = function (s, type) {
    const t = FL.CAR_TYPES[type];
    if (!t || !t.cost) return 'Cannot build';
    if (!H.hasCar(s, 'workshop')) return 'Needs a working Workshop';
    if (s.cars.length >= FL.MAX_CARS) return `Train at maximum length (${FL.MAX_CARS})`;
    if (s.res.parts < t.cost) return `Needs ${t.cost} parts`;
    return null;
  };
  FL.buildCar = function (s, type) {
    if (FL.canBuild(s, type)) return false;
    const t = FL.CAR_TYPES[type];
    s.res.parts -= t.cost;
    H.addCar(s, type, 100);
    log(s, `The Workshop welds a new ${t.name} onto the train.`, 'good');
    if (t.cls) H.mod(s, t.cls, 5, 4, 'New living space');
    return true;
  };

  FL.decoupleCar = function (s, id) {
    const car = s.cars.find((c) => c.id === id);
    if (!car || car.type === 'engine') return false;
    const t = FL.CAR_TYPES[car.type];
    s.cars = s.cars.filter((c) => c !== car);
    s.res.parts += 15;
    log(s, `${t.name} decoupled and left to the ice. Salvaged 15 parts.`, 'warn');
    if (t.cls) {
      H.mod(s, t.cls, -12, 6, 'Car decoupled');
      if (t.cls === 'tail') H.mod(s, 'third', -4, 6, 'Tail car decoupled');
    }
    clampJobs(s);
    return true;
  };

  FL.setJob = function (s, job, value) {
    const cap = jobCap(s, job);
    const others = FL.JOB_ORDER.reduce((a, j) => a + (j === job ? 0 : s.jobs[j]), 0);
    s.jobs[job] = clamp(Math.round(value), 0, Math.min(cap, Math.max(0, workforce(s) - others)));
  };

  function clampJobs(s) {
    for (const j of FL.JOB_ORDER) s.jobs[j] = Math.min(s.jobs[j], jobCap(s, j));
    const wf = workforce(s);
    let total = FL.JOB_ORDER.reduce((a, j) => a + s.jobs[j], 0);
    while (total > wf) {
      let big = FL.JOB_ORDER[0];
      for (const j of FL.JOB_ORDER) if (s.jobs[j] > s.jobs[big]) big = j;
      s.jobs[big]--;
      total--;
    }
  }
  FL.clampJobs = clampJobs;

  // ---------- the day ----------
  FL.step = function (s) {
    if (s.over || s.pendingEvent) return false;
    const e = FL.computeEconomy(s);
    const C = s.classes;
    const report = { deaths: 0, births: 0 };
    const startDeaths = s.deaths;

    // Power
    s.res.power = e.batteryAfter;
    if (e.lifeMet < 1) log(s, `Power shortfall: life support at ${Math.round(e.lifeMet * 100)}%. The cars are freezing.`, 'bad');

    // Food
    s.flags.starving = {};
    const foodAvail = s.res.food + e.foodProd;
    if (foodAvail >= e.foodNeed) {
      s.res.food = foodAvail - e.foodNeed;
    } else {
      const frac = e.foodNeed > 0 ? foodAvail / e.foodNeed : 1;
      s.res.food = 0;
      let dead = 0;
      for (const c of FL.CLASSES) {
        if (e.foodNeedBy[c] <= 0) continue;
        s.flags.starving[c] = true;
        dead += H.kill(s, c, rr(s, C[c].pop * (1 - frac) * 0.06));
      }
      log(s, `The food stores are empty. Only ${Math.round(frac * 100)}% of rations served. ${dead} starved.`, 'bad');
    }
    for (const c of FL.CLASSES) {
      if (C[c].ration === 0 && C[c].pop > 0) {
        s.flags.starving[c] = true;
        const d = H.kill(s, c, rr(s, C[c].pop * 0.015));
        if (d) log(s, `${d} in ${FL.CLASS_INFO[c].name} starved on zero rations.`, 'bad');
      }
    }

    // Water
    s.flags.thirsty = {};
    const waterAvail = s.res.water + e.waterProd;
    if (waterAvail >= e.waterNeed) {
      s.res.water = waterAvail - e.waterNeed;
    } else {
      const frac = e.waterNeed > 0 ? waterAvail / e.waterNeed : 1;
      s.res.water = 0;
      let dead = 0;
      for (const c of FL.CLASSES) {
        s.flags.thirsty[c] = true;
        dead += H.kill(s, c, rr(s, C[c].pop * (1 - frac) * 0.1));
      }
      log(s, `The cisterns are dry. ${dead} died of thirst.`, 'bad');
    }

    // Cold
    if (e.lifeMet < 0.6) {
      let dead = 0;
      for (const c of FL.CLASSES) dead += H.kill(s, c, rr(s, C[c].pop * (0.6 - e.lifeMet) * 0.05));
      if (dead) log(s, `${dead} froze to death in the unheated cars.`, 'bad');
    }

    // Natural mortality and births
    const infF = H.infirmaryF(s);
    for (const c of FL.CLASSES) {
      H.kill(s, c, rr(s, C[c].pop * 0.0008 * infF * 2));
      if (C[c].mood > 55 && s.res.food > e.pop * 2 && !s.flags.starving[c]) {
        const b = rr(s, C[c].pop * 0.003);
        C[c].pop += b;
        s.births += b;
        report.births += b;
      }
    }

    // Moods & unrest (use the targets computed at dawn)
    for (const c of FL.CLASSES) {
      const k = C[c];
      k.mood = clamp(k.mood + (e.moodTarget[c] - k.mood) * 0.3, 0, 100);
      if (c !== 'first') k.unrest = clamp(k.unrest + e.unrestDelta[c], 0, 100);
    }
    for (const m of s.mods) m.days--;
    s.mods = s.mods.filter((m) => m.days > 0);

    // Motion
    s.speed = Math.max(0, e.speedNext);
    s.distance = Math.min(FL.ROUTE_TOTAL, s.distance + s.speed);
    if (s.speed < 8) {
      s.stalledDays++;
      log(s, `The train has STALLED (${s.stalledDays}/3). If it stays still, ice will lock the wheels for good.`, 'bad');
    } else s.stalledDays = 0;

    // Wear
    const g = seg(s);
    for (const car of s.cars) {
      let wear;
      if (car.type === 'engine') {
        wear = (1.2 + FL.THROTTLE[s.throttle].wear + g.wear) * (1.3 - 0.5 * Math.min(1, e.assigned.engine / 20));
      } else {
        wear = 0.6 + rand(s) * 0.8 + g.wear * 0.4;
      }
      damageCar(s, car, wear);
    }

    // Parts and maintenance
    s.res.parts += e.partsProd;
    if (s.autoRepair) {
      const order = [...s.cars].sort((a, b) => a.cond - b.cond);
      for (const car of order) {
        const thr = car.type === 'engine' ? 70 : 55;
        while (car.cond < thr && s.res.parts >= FL.REPAIR_COST) FL.repairCar(s, car.id);
      }
    }
    clampJobs(s);

    // Segment change -> station stop
    const si = segIndexAt(s.distance);
    if (si !== s.segIndex && s.distance < FL.ROUTE_TOTAL) {
      s.segIndex = si;
      log(s, `Entering ${FL.ROUTE[si].name}. ${FL.ROUTE[si].desc}`, 'info');
      s.queue.push('station');
    }

    report.deaths = s.deaths - startDeaths;
    if (report.deaths > 0 || report.births > 0) {
      const bits = [];
      if (report.deaths) bits.push(`${report.deaths} died`);
      if (report.births) bits.push(`${report.births} born`);
      log(s, `Day ${s.day}: ${bits.join(', ')}.`, report.deaths > report.births ? 'warn' : 'info');
    }

    s.day++;
    checkWarnings(s, e);
    checkOver(s);
    if (!s.over) maybeEvent(s);
    return true;
  };

  function checkWarnings(s, e) {
    const C = s.classes;
    if (C.first.mood <= 25 && C.first.mood > 12) log(s, 'First Class is talking about replacing you. Keep them content.', 'warn');
    for (const c of ['tail', 'third', 'second']) {
      if (C[c].unrest >= 75 && C[c].unrest < 100) log(s, `${FL.CLASS_INFO[c].name} unrest is boiling over (${Math.round(C[c].unrest)}).`, 'warn');
    }
    const days = (v, d) => (d < 0 ? v / -d : Infinity);
    if (days(s.res.food, e.foodDelta) < 4) log(s, 'Food will run out within days.', 'warn');
    if (days(s.res.water, e.waterDelta) < 4) log(s, 'Water will run out within days.', 'warn');
  }

  function checkOver(s) {
    if (s.over) return;
    const C = s.classes;
    const pop = totalPop(s);
    if (s.distance >= FL.ROUTE_TOTAL) {
      s.over = { win: true, title: 'The Circuit is Complete', text: `The Frostline rolls into Halvard Terminus on day ${s.day}. ${pop} souls survive to begin another lap of the frozen world.` };
    } else if (pop <= 0 || workforce(s) < 8) {
      s.over = { win: false, title: 'Silence on the Line', text: 'Too few remain to keep the train alive. The Frostline becomes another frozen monument.' };
    } else if (C.first.mood <= 12) {
      s.over = { win: false, title: 'Deposed', text: 'First Class withdraws its patronage. The guards escort you to the Tail, and a new Conductor takes your chair.' };
    } else if (s.stalledDays >= 3) {
      s.over = { win: false, title: 'Frozen in Place', text: 'The wheels lock under a skin of ice. The Frostline will never move again.' };
    }
    if (s.over) {
      s.pendingEvent = null;
      s.over.score = FL.score(s);
      log(s, s.over.title + '. ' + s.over.text, s.over.win ? 'good' : 'bad');
    }
  }
  FL.checkOver = checkOver;

  FL.score = function (s) {
    const pop = totalPop(s);
    const avgMood = FL.CLASSES.reduce((a, c) => a + s.classes[c].mood * s.classes[c].pop, 0) / Math.max(1, pop);
    let sc = pop * 10 + Math.round(avgMood) * 5 + Math.floor(s.distance / 10);
    if (s.over && s.over.win) sc += 2000 + Math.max(0, 120 - s.day) * 20;
    return Math.round(sc);
  };

  // ---------- events ----------
  function maybeEvent(s) {
    // Uprisings take priority
    for (const c of ['tail', 'third', 'second']) {
      if (s.classes[c].unrest >= 100 && s.classes[c].pop > 0) {
        s.uprisings++;
        if (s.uprisings >= FL.MAX_UPRISINGS) {
          s.over = {
            win: false,
            title: 'Revolution',
            text: `The ${FL.CLASS_INFO[c].name} rises for the last time and the guards break. The train belongs to them now. You will not be needed.`,
          };
          s.over.score = FL.score(s);
          log(s, 'Revolution. The train has fallen.', 'bad');
          return;
        }
        s.pendingEvent = { id: 'uprising', cls: c };
        return;
      }
    }
    if (s.queue.length) {
      s.pendingEvent = { id: s.queue.shift(), seedName: H.int(s, 0, 999) };
      s.lastEventDay = s.day;
      return;
    }
    if (s.day - s.lastEventDay < 2 || !H.chance(s, 0.35)) return;
    const g = seg(s);
    const pool = FL.EVENTS.filter(
      (ev) => !ev.forced && (!ev.cond || ev.cond(s, g)) && (s.eventsSeen[ev.id] == null || s.day - s.eventsSeen[ev.id] >= (ev.cooldown || 12))
    );
    if (!pool.length) return;
    const total = pool.reduce((a, ev) => a + (ev.weight || 1), 0);
    let r = rand(s) * total;
    let chosen = pool[0];
    for (const ev of pool) {
      r -= ev.weight || 1;
      if (r <= 0) {
        chosen = ev;
        break;
      }
    }
    s.pendingEvent = { id: chosen.id, seedName: H.int(s, 0, 999) };
    s.eventsSeen[chosen.id] = s.day;
    s.lastEventDay = s.day;
  }

  FL.getEvent = function (s) {
    const p = s.pendingEvent;
    if (!p) return null;
    const def = FL.EVENTS.find((ev) => ev.id === p.id);
    if (!def) return null;
    return typeof def.build === 'function' ? Object.assign({}, def, def.build(s, p)) : def;
  };

  FL.resolveEvent = function (s, idx) {
    const ev = FL.getEvent(s);
    if (!ev) return null;
    const opt = ev.options[idx];
    if (!opt || (opt.req && !opt.req(s, s.pendingEvent))) return null;
    const p = s.pendingEvent;
    s.pendingEvent = null;
    const text = opt.effect(s, H, p) || '';
    log(s, `${ev.title}: ${text}`, opt.kind || 'event');
    clampJobs(s);
    checkOver(s);
    if (!s.over && s.queue.length && !s.pendingEvent) {
      s.pendingEvent = { id: s.queue.shift(), seedName: H.int(s, 0, 999) };
    }
    return text;
  };
})();
