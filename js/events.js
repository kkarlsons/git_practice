/* FROSTLINE — events. Each option's effect returns a short log line. */
(function () {
  const FL = (globalThis.FL = globalThis.FL || {});
  const CN = (c) => FL.CLASS_INFO[c].name;

  const STATIONS = ['Ostrova Depot', 'Mirn Junction', 'Kaldheim Yard', 'Saint Ilse Halt', 'Bray Siding', 'Old Tolva', 'Ninefold Station', 'Varsk Crossing'];

  FL.EVENTS = [
    // ---- Forced: station stop at each new route segment ----
    {
      id: 'station',
      forced: true,
      build: (s, p) => ({
        title: `Abandoned Station: ${STATIONS[p.seedName % STATIONS.length]}`,
        text: 'A dead station drifts out of the snow. The platform is buried, but the depot roof still stands. There could be food, scrap and spare parts inside, and the cold out there kills.',
      }),
      options: [
        {
          label: 'Send a small scavenging team',
          hint: 'Modest salvage, small risk to Tail volunteers.',
          effect(s, H) {
            const parts = H.int(s, 25, 55);
            const food = H.int(s, 0, 100);
            H.res(s, 'parts', parts);
            H.res(s, 'food', food);
            let t = `The team returns with ${parts} parts and ${food} food.`;
            if (H.chance(s, 0.3)) t += ` ${H.kill(s, 'tail', H.int(s, 1, 2))} did not come back.`;
            return t;
          },
        },
        {
          label: 'Strip the station bare',
          hint: 'Big salvage. Many hands, more lives at risk, the train idles longer.',
          effect(s, H) {
            const parts = H.int(s, 60, 110);
            const food = H.int(s, 60, 200);
            H.res(s, 'parts', parts);
            H.res(s, 'food', food);
            s.speed *= 0.6;
            let t = `A huge haul: ${parts} parts, ${food} food.`;
            if (H.chance(s, 0.55)) {
              t += ` The cold took ${H.kill(s, 'tail', H.int(s, 2, 5))} from the Tail.`;
              H.mod(s, 'tail', -6, 5, 'Lost on the platform');
            }
            return t;
          },
        },
        { label: 'Keep moving', hint: 'No risk, no reward.', effect: () => 'The station vanishes behind you.' },
      ],
    },

    // ---- Uprising (forced when unrest hits 100) ----
    {
      id: 'uprising',
      forced: true,
      build: (s, p) => ({
        title: `Uprising in ${CN(p.cls)}`,
        text: `Barricades go up in ${CN(p.cls)}. They have stormed the bulkhead doors and are demanding to see the Conductor. This is uprising ${s.uprisings} of ${FL.MAX_UPRISINGS}. If it happens a third time, it will be a revolution.`,
      }),
      options: [
        {
          label: 'Send in the guards',
          hint: 'Success depends on guard numbers and First Class loyalty. Bloody either way.',
          kind: 'bad',
          effect(s, H, p) {
            const c = p.cls;
            const e = FL.computeEconomy(s);
            const strength = (e.assigned.security * e.loyalty) / Math.max(1, s.classes[c].pop / 10);
            const ok = H.chance(s, FL.clamp(0.25 + strength * 0.25, 0.2, 0.9));
            const guardsLost = H.int(s, ok ? 1 : 4, ok ? 3 : 8);
            H.kill(s, 'third', guardsLost);
            s.jobs.security = Math.max(0, s.jobs.security - guardsLost);
            if (ok) {
              const d = H.kill(s, c, s.classes[c].pop * 0.06);
              s.classes[c].unrest = 25;
              H.mod(s, c, -15, 8, 'Crushed uprising');
              H.mod(s, 'lower', -5, 6, 'Fear');
              H.mood(s, 'first', 8);
              return `The guards retake the bulkhead. ${d} rebels and ${guardsLost} guards are dead.`;
            }
            const d = H.kill(s, c, s.classes[c].pop * 0.04);
            s.classes[c].unrest = 60;
            const car = H.damage(s, 'randomNonEngine', 40);
            H.mood(s, 'first', -15);
            return `The assault fails. ${guardsLost} guards and ${d} rebels are dead, and ${car ? FL.CAR_TYPES[car.type].name : 'a car'} is wrecked in the fighting.`;
          },
        },
        {
          label: 'Meet their demands',
          hint: 'Standard rations and normal heat for them at least. First Class will be furious.',
          effect(s, H, p) {
            const k = s.classes[p.cls];
            k.ration = Math.max(k.ration, 2);
            k.heat = Math.max(k.heat, 1);
            k.unrest = 20;
            H.res(s, 'food', -80);
            H.mod(s, p.cls, 12, 8, 'Demands met');
            H.mod(s, 'first', -18, 10, 'Capitulation');
            return `You sign their charter. ${CN(p.cls)} rations and heat are raised.`;
          },
        },
        {
          label: 'Seal the bulkheads',
          hint: 'Lock them in and cut supplies for a while. Cheap, cruel and only half-effective.',
          kind: 'bad',
          effect(s, H, p) {
            const d = H.kill(s, p.cls, s.classes[p.cls].pop * 0.05);
            s.classes[p.cls].unrest = 55;
            H.mod(s, p.cls, -20, 10, 'Sealed in');
            H.mod(s, 'lower', -6, 8, 'The sealed doors');
            H.mood(s, 'first', 4);
            return `The doors are welded shut for three days. ${d} die behind them.`;
          },
        },
      ],
    },

    // ---- Random events ----
    {
      id: 'blight',
      title: 'Grey Blight',
      text: 'A powdery grey fungus is creeping across the greenhouse beds. The growers say it will spread to every tray within days.',
      cond: (s, g) => FL.H.hasCar(s, 'greenhouse'),
      options: [
        { label: 'Burn the infected beds', hint: 'Certain loss, but contained.', effect(s, H) { H.damage(s, 'greenhouse', 30); H.res(s, 'food', -60); return 'The beds are burned. The greenhouse is scarred but clean.'; } },
        {
          label: 'Treat with fungicide (15 parts)',
          hint: 'Usually works.',
          req: (s) => s.res.parts >= 15,
          effect(s, H) {
            H.res(s, 'parts', -15);
            if (H.chance(s, 0.7)) return 'The treatment holds. The blight withers.';
            H.res(s, 'food', -150);
            H.damage(s, 'greenhouse', 15);
            return 'The fungicide fails. Half a harvest rots on the vine.';
          },
        },
        {
          label: 'Ignore it',
          hint: 'Coin flip.',
          effect(s, H) {
            if (H.chance(s, 0.5)) return 'Against the odds, the blight burns itself out.';
            H.damage(s, 'greenhouse', 50);
            H.res(s, 'food', -100);
            return 'The blight devours the greenhouse.';
          },
        },
      ],
    },
    {
      id: 'gala',
      title: 'The Winter Gala',
      text: 'First Class wants its traditional Winter Gala: roast fish, real wine and an orchestra. The menu alone would feed a Tail car for a week.',
      weight: 1.2,
      options: [
        { label: 'A grand gala', hint: '-120 food, -40 power. First Class delighted; the workers notice.', effect(s, H) { H.res(s, 'food', -120); H.res(s, 'power', -40); H.mod(s, 'first', 20, 8, 'Gala afterglow'); H.mod(s, 'workers', -8, 6, 'Gala excess'); return 'Champagne flows in the Suites while the Tail listens through the walls.'; } },
        { label: 'A modest reception', hint: '-50 food. A polite compromise.', effect(s, H) { H.res(s, 'food', -50); H.mod(s, 'first', 8, 5, 'Modest reception'); return 'A tasteful evening. Nobody is thrilled, nobody is outraged.'; } },
        { label: 'Cancel it', hint: 'First Class takes offense.', effect(s, H) { H.mod(s, 'first', -15, 8, 'Gala cancelled'); H.mod(s, 'workers', 4, 4, 'Gala cancelled'); return 'The orchestra stays in its cases. First Class sulks.'; } },
      ],
    },
    {
      id: 'ice',
      title: 'Ice on the Rails',
      text: 'Lookouts report a sheet of black ice fused over the track ahead. Hit it wrong and the train could derail.',
      weight: 1.3,
      options: [
        {
          label: 'Send a crew out to clear it',
          hint: 'Tail workers risk frostbite and worse.',
          effect(s, H) {
            if (H.chance(s, 0.4)) {
              const d = H.kill(s, 'tail', H.int(s, 1, 3));
              H.mood(s, 'tail', -6);
              return `The track is cleared, but ${d} of the crew freeze before they make it back.`;
            }
            return 'The crew chips the rails clear with picks and torches.';
          },
        },
        { label: 'Ram through it', hint: 'The engine and cars take a beating.', effect(s, H) { H.damage(s, 'engine', 15); const c = H.damage(s, 'randomNonEngine', 12); return `The plough shatters the ice. The engine and the ${c ? FL.CAR_TYPES[c.type].short : 'cars'} take damage.`; } },
        { label: 'Brake and melt it with steam', hint: '-80 power, lose speed.', effect(s, H) { H.res(s, 'power', -80); s.speed *= 0.5; return 'Steam lances hiss for hours. Slow, but safe.'; } },
      ],
    },
    {
      id: 'stowaways',
      title: 'Figures in the Snow',
      build: (s, p) => ({ text: `Lookouts spot ${4 + (p.seedName % 6)} survivors from a dead outpost clinging to the rear coupler, half-frozen. They beg to be let in.` }),
      options: [
        { label: 'Take them into the Tail', hint: 'More mouths, more hands. First Class disapproves.', effect(s, H, p) { const n = 4 + (p.seedName % 6); H.addPop(s, 'tail', n); H.mood(s, 'tail', 6); H.mod(s, 'first', -5, 5, 'Riffraff aboard'); return `${n} new souls join the Tail.`; } },
        { label: 'Put them to work in Third Class', hint: 'Skilled hands, but Third Class is wary of strangers.', effect(s, H, p) { const n = 4 + (p.seedName % 6); H.addPop(s, 'third', n); H.mod(s, 'third', -4, 5, 'Strangers in the bunks'); return `${n} survivors are given bunks and work orders in Third Class.`; } },
        { label: 'Turn them away', hint: 'The train is full. The lower classes will remember.', kind: 'bad', effect(s, H) { H.mod(s, 'tail', -10, 6, 'Left in the snow'); H.mod(s, 'third', -4, 5, 'Left in the snow'); H.mod(s, 'second', -3, 5, 'Left in the snow'); return 'The coupler is shaken loose. Nobody looks out the rear window for a while.'; } },
      ],
    },
    {
      id: 'smuggling',
      title: 'The Ration Ring',
      text: 'Second Class auditors have found a smuggling ring in Third Class. They have been skimming food from the greenhouse and trading it to the Tail.',
      cond: (s) => s.classes.third.pop > 10,
      options: [
        { label: 'Raid the barracks', hint: 'Recover the stash. Third Class seethes.', effect(s, H) { H.res(s, 'food', 80); H.unrest(s, 'third', 15); H.mood(s, 'third', -8); H.mood(s, 'tail', -4); return 'Guards tear the bunks apart and recover 80 food.'; } },
        { label: 'Turn a blind eye', hint: 'Lose food, keep the peace.', effect(s, H) { H.res(s, 'food', -60); H.mood(s, 'third', 6); H.mood(s, 'tail', 4); return 'The ring keeps operating. Somehow everyone is a little happier.'; } },
        { label: 'Recruit them as informants', hint: 'Less unrest in Third. Second Class finds it distasteful.', effect(s, H) { H.unrest(s, 'third', -10); H.unrest(s, 'tail', 5); H.mod(s, 'second', -6, 6, 'Corruption'); return 'The smugglers now report to you as well as trade.'; } },
      ],
    },
    {
      id: 'fever',
      title: 'Barracks Fever',
      text: 'A hacking fever is spreading through Third Class. The infirmary is already stretched.',
      cond: (s) => s.classes.third.pop > 20,
      options: [
        { label: 'Quarantine the barracks', hint: 'Few deaths, miserable workers.', effect(s, H) { const d = H.kill(s, 'third', H.rr(s, s.classes.third.pop * 0.012 * H.infirmaryF(s))); H.mod(s, 'third', -10, 6, 'Quarantine'); return `The barracks are sealed. ${d} succumb.`; } },
        { label: 'Let it run its course', hint: 'Deaths, possibly in the Tail too.', kind: 'bad', effect(s, H) { const f = H.infirmaryF(s); const d = H.kill(s, 'third', H.rr(s, s.classes.third.pop * 0.06 * f)) + H.kill(s, 'tail', H.rr(s, s.classes.tail.pop * 0.025 * f)); return `The fever burns through the lower cars. ${d} dead.`; } },
        { label: 'Requisition First Class medicine', hint: 'No deaths. First Class is outraged.', effect(s, H) { H.mod(s, 'first', -15, 8, 'Medicine requisitioned'); H.mod(s, 'third', 6, 6, 'Saved by medicine'); return 'Crates of antibiotics leave the Suites under guard. Everyone recovers.'; } },
      ],
    },
    {
      id: 'coolant',
      title: 'Coolant Leak',
      text: 'A coolant line in the Engine has split. The engineers are holding it shut with rags and prayers.',
      options: [
        { label: 'Repair it properly (20 parts)', hint: 'Safe.', req: (s) => s.res.parts >= 20, effect(s, H) { H.res(s, 'parts', -20); return 'The line is replaced. The engine hums.'; } },
        { label: 'Run it hot', hint: 'Heavy engine wear.', kind: 'bad', effect(s, H) { H.damage(s, 'engine', 25); return 'The engine screams through the night. Something inside is warped.'; } },
        { label: 'Shut down for repairs', hint: 'Lose most of a day of travel.', effect(s, H) { s.speed *= 0.35; H.damage(s, 'engine', -10); return 'The train coasts while engineers rebuild the cooling loop.'; } },
      ],
    },
    {
      id: 'poet',
      title: 'Songs from the Tail',
      text: 'A singer in the Tail is spreading songs about the "warm cars up front". The verses are catchy, and pointed.',
      options: [
        { label: 'Let them sing', hint: 'Tail spirits rise. First Class bristles.', effect(s, H) { H.mod(s, 'tail', 10, 8, 'Songs of the Tail'); H.mod(s, 'first', -6, 6, 'Seditious songs'); return 'The songs drift forward through the vents for days.'; } },
        { label: 'Silence the singer', hint: 'First Class approves. The Tail does not forget.', kind: 'bad', effect(s, H) { H.unrest(s, 'tail', 12); H.mood(s, 'tail', -6); H.mood(s, 'first', 4); return 'The singer is taken to the brig. The Tail goes quiet in a way you do not like.'; } },
        {
          label: 'Invite them to perform in First Class',
          hint: 'A gamble on goodwill.',
          effect(s, H) {
            H.mod(s, 'tail', 6, 6, 'Our singer up front');
            if (H.chance(s, 0.5)) { H.mod(s, 'first', 8, 6, 'A charming novelty'); return 'First Class is charmed. For one night, the train sings together.'; }
            H.mod(s, 'first', -10, 6, 'Insulted by songs'); return 'The singer performs the pointed verses. First Class walks out.';
          },
        },
      ],
    },
    {
      id: 'petition',
      title: 'Second Class Petition',
      text: 'The clerks and teachers of Second Class submit a formal petition, stamped in triplicate, for better provisions and recognition of their service.',
      options: [
        { label: 'Grant a stipend (-60 food)', hint: 'Second Class morale up. That means better administration.', effect(s, H) { H.res(s, 'food', -60); H.mod(s, 'second', 12, 8, 'Stipend granted'); return 'The petition is approved with a flourish.'; } },
        { label: 'Raise their heat to High', hint: 'A lasting boost that costs power every day.', effect(s, H) { s.classes.second.heat = 2; H.mood(s, 'second', 8); return 'Second Class heating is raised to High.'; } },
        { label: 'Deny it', hint: 'They grumble, and the paperwork slows.', effect(s, H) { H.mod(s, 'second', -10, 8, 'Petition denied'); H.unrest(s, 'second', 10); return 'The petition is returned unread.'; } },
      ],
    },
    {
      id: 'aurora',
      title: 'Aurora',
      text: 'The clouds tear open and green fire ripples across the sky. In every car, people press their faces to the frosted glass.',
      weight: 0.6,
      cooldown: 20,
      options: [{ label: 'Dim the lights and let them watch', hint: 'A rare good night.', kind: 'good', effect(s, H) { H.mod(s, 'all', 6, 4, 'The aurora'); return 'For one night, nobody argues.'; } }],
    },
    {
      id: 'filter',
      title: 'Cracked Filter',
      text: 'The main filter stack in the Water Works has cracked. Grit and rust are getting into the drinking supply.',
      cond: (s) => FL.H.hasCar(s, 'water'),
      options: [
        { label: 'Replace it (15 parts)', hint: 'Clean fix.', req: (s) => s.res.parts >= 15, effect(s, H) { H.res(s, 'parts', -15); return 'A new filter stack is fitted.'; } },
        { label: 'Boil everything', hint: '-100 power, -80 water.', effect(s, H) { H.res(s, 'power', -100); H.res(s, 'water', -80); return 'Every drop is boiled. The batteries groan.'; } },
        { label: 'Patch it', hint: 'The Water Works takes damage.', effect(s, H) { H.damage(s, 'water', 35); return 'A welded patch holds, for now.'; } },
      ],
    },
    {
      id: 'strike',
      title: 'Engine Crew Grievance',
      text: 'The stokers are threatening to walk out. They say the heat and the hours are killing them, and they want double rations.',
      cond: (s) => s.jobs.engine > 0,
      options: [
        { label: 'Pay them (-80 food)', hint: 'Fair is fair.', effect(s, H) { H.res(s, 'food', -80); H.mood(s, 'third', 5); return 'Double rations go to the engine crew. They return to work grinning.'; } },
        { label: 'Threaten them', hint: 'They go back to work, angry.', kind: 'bad', effect(s, H) { H.unrest(s, 'third', 15); H.mod(s, 'workers', -5, 6, 'Threats'); return 'Guards stand at the engine doors. The stoking resumes, sullenly.'; } },
        { label: 'Promise improvements later', hint: 'Buys time. They might not believe you.', effect(s, H) { if (H.chance(s, 0.5)) return 'They take you at your word, for now.'; H.mod(s, 'third', -6, 10, 'Empty promises'); return 'Nobody believes you. Work continues, slowly.'; } },
      ],
    },
    {
      id: 'derelict',
      title: 'Derelict on a Siding',
      text: 'An abandoned freight car sits on a siding beside the main line, crusted in ice. You could strip it for parts, or couple it on.',
      options: [
        { label: 'Strip it for parts', hint: '+40 to 70 parts.', kind: 'good', effect(s, H) { const p = H.int(s, 40, 70); H.res(s, 'parts', p); return `Crews cut it apart: ${p} parts.`; } },
        {
          label: 'Couple it as a new Tail car',
          hint: 'More room for the Tail. Battered, and adds weight.',
          req: (s) => s.cars.length < FL.MAX_CARS,
          effect(s, H) { H.addCar(s, 'tail', 40); H.mod(s, 'tail', 6, 6, 'More room'); return 'The old car is patched and coupled to the Tail.'; },
        },
        { label: 'Leave it', hint: 'No time to stop.', effect: () => 'The derelict slides past.' },
      ],
    },
    {
      id: 'avalanche',
      title: 'Avalanche Warning',
      text: 'The slopes above the line are groaning. Spotters think the whole face could come down on the train.',
      cond: (s, g) => g.tag === 'mountain',
      weight: 2,
      cooldown: 6,
      options: [
        {
          label: 'Full speed through',
          hint: 'Maybe you outrun it.',
          effect(s, H) {
            if (H.chance(s, 0.5)) return 'Snow thunders down behind the last car. You made it.';
            const car = H.damage(s, 'randomNonEngine', 40);
            const t = FL.CAR_TYPES[car.type];
            let txt = `The avalanche clips the ${t.name}.`;
            if (t.cls) txt += ` ${H.kill(s, t.cls, H.int(s, 1, 4))} are killed.`;
            return txt;
          },
        },
        { label: 'Blast it first (20 parts)', hint: 'Controlled demolition. Safe.', req: (s) => s.res.parts >= 20, effect(s, H) { H.res(s, 'parts', -20); return 'Charges bring the slope down ahead of time. The line is cleared.'; } },
        { label: 'Stop and wait it out', hint: 'Lose speed. The Tail does the digging.', effect(s, H) { s.speed *= 0.3; H.mod(s, 'tail', -8, 5, 'Digging shifts'); return 'The train waits while Tail crews dig through the run-off.'; } },
      ],
    },
    {
      id: 'causeway',
      title: 'Groaning Trestles',
      text: 'The old bridge supports beneath the train are groaning under the load. Something down there is not as strong as it was.',
      cond: (s, g) => g.tag === 'bridge',
      weight: 2,
      cooldown: 6,
      options: [
        { label: 'Cross slowly', hint: 'Lose speed.', effect(s) { s.speed *= 0.4; return 'You creep across at walking pace.'; } },
        {
          label: 'Cross at speed',
          hint: 'Fast, and the trestles may give.',
          effect(s, H) {
            if (H.chance(s, 0.65)) return 'The bridge shudders but holds.';
            const car = H.damage(s, 'randomNonEngine', 50);
            const t = FL.CAR_TYPES[car.type];
            let txt = `A span drops and the ${t.name} is battered.`;
            if (t.cls) txt += ` ${H.kill(s, t.cls, H.int(s, 2, 5))} are killed.`;
            return txt;
          },
        },
        { label: 'Jettison scrap ballast (-25 parts)', hint: 'Lighten the load.', req: (s) => s.res.parts >= 25, effect(s, H) { H.res(s, 'parts', -25); return 'Tonnes of scrap tumble into the abyss. The bridge holds.'; } },
      ],
    },
    {
      id: 'birth',
      title: 'First Child of the Season',
      text: 'A child is born in the Tail, the first this season. Word spreads car to car.',
      weight: 0.6,
      cooldown: 25,
      options: [
        { label: 'Celebrate trainwide (-30 food)', hint: 'A rare moment of unity.', kind: 'good', effect(s, H) { H.addPop(s, 'tail', 1); H.res(s, 'food', -30); H.mod(s, 'all', 5, 5, 'A new life'); return 'Cake is passed down the train, all the way to the Tail.'; } },
        { label: 'Note it in the ledger', hint: 'Nothing special.', effect(s, H) { H.addPop(s, 'tail', 1); return 'Population: +1.'; } },
      ],
    },
    {
      id: 'conspiracy',
      title: 'Whispers in the Suites',
      text: 'Your informants say the financiers of First Class are meeting behind closed doors, and your name keeps coming up.',
      cond: (s) => s.classes.first.mood < 40,
      weight: 2,
      cooldown: 8,
      options: [
        { label: 'Appease them (-80 food, -20 parts)', hint: 'Luxuries buy loyalty.', req: (s) => s.res.parts >= 20, effect(s, H) { H.res(s, 'food', -80); H.res(s, 'parts', -20); H.mood(s, 'first', 14); return 'Crates of delicacies and a new brass fitting for the Suites smooth things over.'; } },
        { label: 'Arrest the ringleader', hint: 'The lower classes cheer. First Class is shaken.', kind: 'bad', effect(s, H) { H.kill(s, 'first', 1); H.mood(s, 'first', -10); H.mod(s, 'lower', 6, 6, 'A financier arrested'); return 'A financier is marched to the brig in a silk dressing gown.'; } },
        { label: 'Ignore it', hint: 'They resent being ignored.', effect(s, H) { H.mod(s, 'first', -8, 8, 'Ignored'); return 'The whispers grow louder.'; } },
      ],
    },
    {
      id: 'battery',
      title: 'Battery Fire',
      text: 'Smoke pours from the battery racks beneath the Engine. A fire is spreading through the cells.',
      cond: (s) => s.res.power > 120,
      options: [
        { label: 'Flood the cells', hint: 'Lose 150 stored power.', effect(s, H) { H.res(s, 'power', -150); return 'The fire dies in a hiss of steam, and so does much of the charge.'; } },
        {
          label: 'Fight it by hand',
          hint: 'Risky for the crew.',
          effect(s, H) {
            if (H.chance(s, 0.6)) { H.res(s, 'power', -40); return 'The crew beats the fire back with extinguishers.'; }
            const d = H.kill(s, 'third', H.int(s, 1, 3)); H.damage(s, 'engine', 10); H.res(s, 'power', -90);
            return `The fire flares. ${d} crew are lost and the Engine is scorched.`;
          },
        },
      ],
    },
    {
      id: 'lessons',
      title: 'Lessons for the Tail',
      text: 'A group of Second Class teachers offer to hold lessons for the children of the Tail.',
      options: [
        { label: 'Allow it', hint: 'Hope for the Tail. First Class mutters about ideas.', kind: 'good', effect(s, H) { H.mod(s, 'tail', 8, 10, 'Lessons'); H.mood(s, 'second', 4); H.mod(s, 'first', -4, 6, 'Educating the Tail'); return 'A chalkboard is carried to the back of the train.'; } },
        { label: 'Forbid it', hint: 'Order is maintained.', effect(s, H) { H.unrest(s, 'tail', 6); H.mood(s, 'second', -4); return 'The teachers are thanked and sent back to their quarters.'; } },
      ],
    },
    {
      id: 'heatwave',
      title: 'Thermal Vent',
      text: 'The line passes over an old geothermal field. Warm air rises through the floor grates and the snow melts on the roof.',
      weight: 0.7,
      cooldown: 20,
      options: [
        { label: 'Fill the cisterns', hint: '+150 water.', kind: 'good', effect(s, H) { H.res(s, 'water', 150); return 'Meltwater pours into the cisterns.'; } },
        { label: 'Bank the heat', hint: '+150 power.', kind: 'good', effect(s, H) { H.res(s, 'power', 150); return 'The heat exchangers charge the batteries.'; } },
      ],
    },
  ];
})();
