/* FROSTLINE — static game data: classes, cars, route, policies. */
(function () {
  const FL = (globalThis.FL = globalThis.FL || {});

  FL.CLASSES = ['tail', 'third', 'second', 'first'];

  FL.CLASS_INFO = {
    tail: {
      name: 'Tail',
      blurb: 'Stowaways and the dispossessed. Crowded, cold, and counting every slight.',
      baseMood: 55,
      workShare: 0.55, // fraction of this class able to work
      ineqWeight: 4,
    },
    third: {
      name: 'Third Class',
      blurb: 'The hands that keep the train alive: growers, mechanics, stokers.',
      baseMood: 50,
      workShare: 0.65,
      ineqWeight: 3,
    },
    second: {
      name: 'Second Class',
      blurb: 'Clerks, teachers and medics. Their morale steers the whole administration.',
      baseMood: 52,
      workShare: 0,
      ineqWeight: 1.5,
    },
    first: {
      name: 'First Class',
      blurb: 'The financiers of the line. The guards answer to them, and they expect comfort.',
      baseMood: 55,
      workShare: 0,
      ineqWeight: 0,
    },
  };

  FL.RATIONS = [
    { name: 'None', mult: 0 },
    { name: 'Meager', mult: 0.6 },
    { name: 'Standard', mult: 1 },
    { name: 'Generous', mult: 1.6 },
  ];
  // Mood effect of rations for each class (index = ration level)
  FL.RATION_MOOD = {
    tail: [-45, -15, 5, 15],
    third: [-45, -15, 5, 15],
    second: [-45, -15, 5, 15],
    first: [-60, -30, -8, 15],
  };

  FL.HEAT = [
    { name: 'Low', cost: 6 },
    { name: 'Normal', cost: 12 },
    { name: 'High', cost: 20 },
  ];
  FL.HEAT_MOOD = {
    tail: [-12, 0, 8],
    third: [-12, 0, 8],
    second: [-12, 0, 8],
    first: [-20, -5, 8],
  };

  FL.THROTTLE = [
    { name: 'Coast', mult: 0.5, wear: 0 },
    { name: 'Cruise', mult: 0.8, wear: 0.4 },
    { name: 'Full', mult: 1.0, wear: 1.0 },
  ];

  FL.SECURITY = [
    { name: 'Lax', supp: 0.5, lowerMood: 4, firstMood: -4 },
    { name: 'Normal', supp: 1, lowerMood: 0, firstMood: 0 },
    { name: 'Crackdown', supp: 2, lowerMood: -10, firstMood: 5 },
  ];

  FL.JOBS = {
    greenhouse: { name: 'Greenhouse', car: 'greenhouse', desc: 'Grow food. 4 food per worker.' },
    water: { name: 'Water Works', car: 'water', desc: 'Melt and filter snow. 10 water per worker, 1.5 power each.' },
    engine: { name: 'Engine Crew', car: 'engine', desc: 'Stoke and tend the engine. 20 crew for full output; fewer means more wear.' },
    workshop: { name: 'Workshop', car: 'workshop', desc: 'Salvage and machine spare parts. 0.45 parts per worker.' },
    security: { name: 'Guards', car: 'armory', desc: 'Suppress unrest. Loyal to First Class: their effectiveness follows First Class mood.' },
  };
  FL.JOB_ORDER = ['greenhouse', 'water', 'engine', 'workshop', 'security'];

  // Car types. Order in FL.CAR_ORDER determines placement from engine (front) to tail.
  FL.CAR_TYPES = {
    engine: { name: 'The Engine', short: 'Engine', weight: 20, heat: 0, job: 'engine', jobCap: 25, desc: 'The heart of the train. If it stops, the ice takes everything.' },
    first: { name: 'First Class Suites', short: 'First', weight: 12, cap: 25, cls: 'first', cost: 120, desc: 'Velvet, brass and warm baths.' },
    greenhouse: { name: 'Greenhouse', short: 'Greenhouse', weight: 14, heat: 14, job: 'greenhouse', jobCap: 40, cost: 120, desc: 'Hydroponic beds under sun-lamps. Needs heat and hands.' },
    second: { name: 'Second Class Quarters', short: 'Second', weight: 10, cap: 50, cls: 'second', cost: 90, desc: 'Tidy bunks, a schoolroom and the ledger office.' },
    water: { name: 'Water Works', short: 'Water', weight: 12, heat: 8, job: 'water', jobCap: 30, cost: 100, desc: 'Scoops snow from the roof and melts it down.' },
    infirmary: { name: 'Infirmary', short: 'Infirmary', weight: 8, heat: 8, cost: 90, desc: 'Halves deaths from sickness while in good repair.' },
    workshop: { name: 'Workshop', short: 'Workshop', weight: 10, heat: 6, job: 'workshop', jobCap: 20, cost: 100, desc: 'Lathes and welders. Makes the parts that keep everything running.' },
    armory: { name: 'Armory', short: 'Armory', weight: 8, heat: 5, job: 'security', jobCap: 30, cost: 80, desc: 'Barracks for the guards.' },
    third: { name: 'Third Class Barracks', short: 'Third', weight: 10, cap: 85, cls: 'third', cost: 70, desc: 'Triple bunks and a shared stove.' },
    vats: { name: 'Protein Vats', short: 'Vats', weight: 12, heat: 8, cost: 110, food: 90, desc: 'Grey protein blocks, 90 a day. Nobody asks what is in them.' },
    tail: { name: 'Tail Car', short: 'Tail', weight: 8, cap: 55, cls: 'tail', cost: 50, desc: 'Bare steel and too many bodies.' },
  };
  FL.CAR_ORDER = ['engine', 'first', 'greenhouse', 'second', 'water', 'infirmary', 'workshop', 'armory', 'third', 'vats', 'tail'];
  FL.BUILDABLE = ['tail', 'third', 'greenhouse', 'water', 'vats', 'workshop', 'armory', 'infirmary', 'second', 'first'];
  FL.MAX_CARS = 16;

  FL.MAX_SPEED = 110; // km per day at full throttle with full power
  FL.BATTERY_CAP = 400;
  FL.MOTIVE_K = 1.5; // power per tonne at plains
  FL.ENGINE_BASE = 470;

  // The Circuit — one full loop of the dead world.
  FL.ROUTE = [
    { name: 'The Ashen Plains', len: 800, motive: 1.0, heat: 1.0, wear: 0, tag: 'plains', desc: 'Flat grey tundra. Easy running.' },
    { name: 'Kessel Pass', len: 500, motive: 1.75, heat: 1.15, wear: 1.0, tag: 'mountain', desc: 'A brutal climb. The engine strains.' },
    { name: 'The Frozen Sea Causeway', len: 900, motive: 1.1, heat: 1.2, wear: 0.3, tag: 'bridge', desc: 'Miles of trestle over pack ice.' },
    { name: 'Viaduct of the Drowned City', len: 600, motive: 1.2, heat: 1.0, wear: 0.4, tag: 'bridge', desc: 'Old towers poke through the snow beneath.' },
    { name: 'The Long Tunnel', len: 400, motive: 1.0, heat: 0.7, wear: 0, tag: 'tunnel', desc: 'Sheltered from the wind. Heating is cheap.' },
    { name: 'Glacier Ridge', len: 700, motive: 1.85, heat: 1.2, wear: 1.2, tag: 'mountain', desc: 'Steep, icy and unforgiving.' },
    { name: 'The Whiteout Steppe', len: 1100, motive: 1.1, heat: 1.35, wear: 0.2, tag: 'plains', desc: 'Endless blizzard. Bitter cold.' },
    { name: 'Approach to Halvard Terminus', len: 1000, motive: 1.0, heat: 1.0, wear: 0, tag: 'plains', desc: 'The home stretch. The circuit closes.' },
  ];
  FL.ROUTE_TOTAL = FL.ROUTE.reduce((a, r) => a + r.len, 0);

  FL.MAX_UPRISINGS = 3; // the third uprising becomes a revolution
})();
