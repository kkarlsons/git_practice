/* FROSTLINE — rendering and input. */
(function () {
  const FL = globalThis.FL;
  const SAVE_KEY = 'frostline-save-v1';
  const $ = (sel, root = document) => root.querySelector(sel);

  let S = null;
  const ui = { openWhy: new Set(), modal: null, carId: null, confirmDecouple: false, lastLogLen: 0 };

  // ---------- formatting ----------
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const sgn = (n, d = 0) => {
    const v = Number(n.toFixed(d));
    return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
  };
  const moodColor = (m) => `hsl(${Math.round((m / 100) * 130)}, 70%, 55%)`;
  const deltaClass = (d) => (d > 0.5 ? 'pos' : d < -0.5 ? 'neg' : 'zero');

  // ---------- persistence ----------
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ }
  }
  function loadSave() {
    try {
      const t = localStorage.getItem(SAVE_KEY);
      const s = t ? JSON.parse(t) : null;
      return s && s.version === 1 ? s : null;
    } catch (e) { return null; }
  }

  // ---------- render ----------
  function render() {
    const e = FL.computeEconomy(S);
    renderTop(e);
    renderResources(e);
    renderRoute(e);
    renderTrain(e);
    renderWarnings(e);
    renderClasses(e);
    renderLabor(e);
    renderCommand(e);
    renderLog();
    renderAdvance();
    renderModal(e);
    setScenery(e);
  }

  function renderTop(e) {
    $('#dayinfo').innerHTML = `<b>Day ${S.day}</b><span class="sep">·</span>${esc(e.segment.name)}`;
  }

  function resCard(icon, label, value, sub, delta, extra) {
    return `<div class="res">
      <div class="res-icon">${icon}</div>
      <div class="res-main">
        <div class="res-label">${label}</div>
        <div class="res-value">${value}${delta != null ? ` <span class="delta ${deltaClass(delta)}">${sgn(delta)}/day</span>` : ''}</div>
        <div class="res-sub">${sub || '&nbsp;'}</div>
      </div>${extra || ''}
    </div>`;
  }
  const daysLeft = (stock, d) => (d < -0.5 ? `<span class="${stock / -d < 6 ? 'neg' : ''}">~${Math.floor(stock / -d)} days left</span>` : 'stable');

  function renderResources(e) {
    const r = S.res;
    const pct = (r.power / FL.BATTERY_CAP) * 100;
    $('#resources').innerHTML = [
      resCard('🌾', 'Food', fmt(r.food), daysLeft(r.food, e.foodDelta), e.foodDelta),
      resCard('💧', 'Water', fmt(r.water), daysLeft(r.water, e.waterDelta), e.waterDelta),
      resCard('⚡', 'Battery', `${fmt(r.power)}<small>/${FL.BATTERY_CAP}</small>`, `<span class="bar"><i style="width:${pct}%"></i></span>`, e.powerDelta),
      resCard('⚙', 'Parts', fmt(r.parts), `repair costs ${FL.REPAIR_COST}`, e.partsProd),
      resCard('👥', 'Souls', fmt(e.pop), `${e.workforce} able to work`, null),
      resCard('🚂', 'Speed', `${Math.round(S.speed)}<small> km/day</small>`, `heading to ${Math.round(e.speedNext)}`, null),
    ].join('');
  }

  function renderRoute(e) {
    let acc = 0;
    const segs = FL.ROUTE.map((g, i) => {
      const left = (acc / FL.ROUTE_TOTAL) * 100;
      const w = (g.len / FL.ROUTE_TOTAL) * 100;
      acc += g.len;
      const active = i === FL.segIndexAt(S.distance) ? ' active' : '';
      return `<div class="seg seg-${g.tag}${active}" style="left:${left}%;width:${w}%" title="${esc(g.name)}: ${esc(g.desc)}"></div>`;
    }).join('');
    const p = (S.distance / FL.ROUTE_TOTAL) * 100;
    const segEnd = FL.ROUTE.slice(0, FL.segIndexAt(S.distance) + 1).reduce((a, g) => a + g.len, 0);
    $('#route').innerHTML = `
      <div class="route-bar">${segs}<div class="route-fill" style="width:${p}%"></div><div class="route-marker" style="left:${p}%">▶</div></div>
      <div class="route-labels">
        <span><b>${esc(e.segment.name)}</b> · ${esc(e.segment.desc)} <span class="muted">${fmt(segEnd - S.distance)} km to the next station</span></span>
        <span class="muted">${fmt(S.distance)} / ${fmt(FL.ROUTE_TOTAL)} km to Halvard Terminus</span>
      </div>`;
  }

  function carHTML(car) {
    const t = FL.CAR_TYPES[car.type];
    const cls = t.cls ? S.classes[t.cls] : null;
    const glow = cls ? ['cold', 'warm', 'hot'][cls.heat] : 'work';
    const windows = car.type === 'engine' ? '' : `<div class="windows">${'<i></i>'.repeat(car.type === 'tail' ? 3 : 4)}</div>`;
    const mood = cls ? `<span class="mood-dot" style="background:${moodColor(cls.mood)}" title="Mood ${Math.round(cls.mood)}"></span>` : '';
    const state = car.cond <= 0 ? ' broken' : car.cond < 35 ? ' worn' : '';
    const sel = ui.carId === car.id ? ' selected' : '';
    return `<button class="car car-${car.type} glow-${glow}${state}${sel}" data-action="car" data-id="${car.id}" title="${esc(t.name)}: ${Math.round(car.cond)}% condition">
      <div class="car-body">${windows}<div class="car-label">${mood}${esc(t.short)}</div></div>
      <div class="car-cond"><i style="width:${car.cond}%;background:${moodColor(car.cond)}"></i></div>
      <div class="wheels"><span></span><span></span></div>
    </button>`;
  }

  function renderTrain() {
    // Engine leads on the right; the tail trails on the left.
    $('#train').innerHTML = [...S.cars].reverse().map(carHTML).join('<div class="coupler"></div>');
    if (!ui.trainScrolled) {
      const sc = $('#train-scroll');
      sc.scrollLeft = sc.scrollWidth;
      ui.trainScrolled = true;
    }
  }

  function renderWarnings(e) {
    const w = [];
    const C = S.classes;
    if (S.stalledDays > 0) w.push(['bad', `STALLED ${S.stalledDays}/3: get the train moving!`]);
    const eng = S.cars.find((c) => c.type === 'engine');
    if (eng && eng.cond < 40) w.push(['bad', `Engine at ${Math.round(eng.cond)}%`]);
    if (e.lifeMet < 1) w.push(['bad', 'Life support underpowered']);
    if (e.speedTarget < 30) w.push(['warn', 'Not enough power to move at speed']);
    if (e.foodDelta < 0 && S.res.food / -e.foodDelta < 6) w.push(['warn', 'Food running out']);
    if (e.waterDelta < 0 && S.res.water / -e.waterDelta < 6) w.push(['warn', 'Water running out']);
    if (C.first.mood < 30) w.push(['bad', 'First Class plotting a coup']);
    for (const c of ['tail', 'third', 'second']) if (C[c].unrest > 65) w.push(['bad', `${FL.CLASS_INFO[c].name} close to uprising`]);
    for (const c of FL.CLASSES) {
      const cap = FL.housingCap(S, c);
      if (C[c].pop > cap * 1.1) w.push(['warn', `${FL.CLASS_INFO[c].name} overcrowded`]);
    }
    $('#warnings').innerHTML = w.map(([k, t]) => `<span class="chip ${k}">${esc(t)}</span>`).join('');
  }

  function segButtons(action, cls, options, current, extra) {
    return `<div class="seg-group">${options
      .map((o, i) => `<button class="seg-btn${i === current ? ' on' : ''}" data-action="${action}" data-cls="${cls}" data-v="${i}"${extra ? ` title="${esc(extra(i))}"` : ''}>${esc(o.name)}</button>`)
      .join('')}</div>`;
  }

  function meter(label, value, color, right) {
    return `<div class="meter"><div class="meter-top"><span>${label}</span><span>${right}</span></div><div class="meter-bar"><i style="width:${FL.clamp(value, 0, 100)}%;background:${color}"></i></div></div>`;
  }

  function renderClasses(e) {
    const C = S.classes;
    $('#classes').innerHTML = FL.CLASSES.map((c) => {
      const k = C[c];
      const info = FL.CLASS_INFO[c];
      const cap = FL.housingCap(S, c);
      const tgt = e.moodTarget[c];
      const arrow = tgt > k.mood + 1 ? '▲' : tgt < k.mood - 1 ? '▼' : '■';
      const moodRight = `${Math.round(k.mood)} <span class="muted">${arrow} ${Math.round(tgt)}</span>`;
      const unrest =
        c === 'first'
          ? meter('Loyalty to you', k.mood, moodColor(k.mood), k.mood < 30 ? '<span class="neg">coup risk</span>' : `guards at ${Math.round(e.loyalty * 100)}%`)
          : meter('Unrest', k.unrest, `hsl(${Math.round(40 - k.unrest * 0.4)},85%,55%)`, `${Math.round(k.unrest)} <span class="${e.unrestDelta[c] > 0 ? 'neg' : 'pos'}">${sgn(e.unrestDelta[c], 1)}</span>`);
      const why = e.mood[c].map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${sgn(v)}</b></li>`).join('');
      const food = Math.round(e.foodNeedBy[c]);
      return `<div class="class-card cc-${c}">
        <div class="cc-head"><h3>${info.name}</h3><span class="muted">${k.pop} people · ${Math.round(cap)} berths</span></div>
        <p class="cc-blurb">${esc(info.blurb)}</p>
        ${meter('Mood', k.mood, moodColor(k.mood), moodRight)}
        ${unrest}
        <div class="cc-row"><span class="cc-lbl">Rations <span class="muted">(${food} food)</span></span>${segButtons('ration', c, FL.RATIONS, k.ration)}</div>
        <div class="cc-row"><span class="cc-lbl">Heat</span>${segButtons('heat', c, FL.HEAT, k.heat, (i) => FL.HEAT[i].cost + ' power per car')}</div>
        <details data-why="${c}"${ui.openWhy.has(c) ? ' open' : ''}><summary>Why this mood?</summary><ul class="why">${why}<li class="why-total"><span>Mood is drifting toward</span><b>${Math.round(tgt)}</b></li></ul></details>
      </div>`;
    }).join('');
  }

  function renderLabor(e) {
    const out = {
      greenhouse: `${fmt(e.foodProd)} food`,
      water: `${fmt(e.waterProd)} water`,
      engine: `${Math.round(e.crewF * 100)}% output`,
      workshop: `${e.partsProd.toFixed(1)} parts`,
      security: `−${e.suppression.toFixed(1)} unrest/day`,
    };
    const rows = FL.JOB_ORDER.map((j) => {
      const cap = e.jobCap[j];
      const v = S.jobs[j];
      return `<div class="job">
        <div class="job-info"><div class="job-name">${FL.JOBS[j].name} <span class="muted">→ ${out[j]}</span></div><div class="job-desc">${esc(FL.JOBS[j].desc)}</div></div>
        <div class="stepper">
          <button class="step" data-action="job" data-job="${j}" data-d="-1" aria-label="Fewer ${FL.JOBS[j].name} workers">−</button>
          <span class="step-v">${v}<small>/${cap}</small></span>
          <button class="step" data-action="job" data-job="${j}" data-d="1" aria-label="More ${FL.JOBS[j].name} workers">+</button>
        </div>
      </div>`;
    }).join('');
    const pct = Math.round(e.intensity * 100);
    $('#labor').innerHTML = `
      <div class="labor-sum">
        <div><b>${e.totalAssigned}</b> of ${e.workforce} workers assigned · <b>${e.idle}</b> resting</div>
        <div class="muted">Shift load ${pct}%: ${e.intensity > 0.9 ? '<span class="neg">overworked (above 90%)</span>' : e.intensity < 0.75 ? '<span class="pos">rest shifts</span>' : 'steady'}. Output ×${e.prodF.toFixed(2)} from morale.</div>
      </div>
      ${rows}
      <p class="tip">Shift+click to move 5 at a time. Workers come from the Tail and Third Class.</p>`;
  }

  function renderCommand(e) {
    const prow = (l, v, cls) => `<div class="prow ${cls || ''}"><span>${l}</span><b>${v}</b></div>`;
    const lifeShort = e.lifeMet < 1 ? ` <span class="neg">(${Math.round(e.lifeMet * 100)}%)</span>` : '';
    const build = FL.BUILDABLE.map((type) => {
      const t = FL.CAR_TYPES[type];
      const why = FL.canBuild(S, type);
      return `<button class="build" data-action="build" data-type="${type}"${why ? ' disabled' : ''} title="${esc(why || t.desc)}"><span>${esc(t.short)}</span><small>${t.cost}⚙</small></button>`;
    }).join('');
    $('#command').innerHTML = `
      <div class="cmd-block">
        <div class="cc-row"><span class="cc-lbl">Throttle</span>${segButtons('throttle', '', FL.THROTTLE, S.throttle)}</div>
        <div class="cc-row"><span class="cc-lbl">Security</span>${segButtons('security', '', FL.SECURITY, S.security)}</div>
      </div>
      <div class="cmd-block power">
        <h4>Power budget</h4>
        ${prow('Engine output', fmt(e.output))}
        ${prow(`Heating ×${(e.segment.heat * e.coldF).toFixed(2)} cold`, '−' + fmt(e.heating))}
        ${prow('Lamps &amp; pumps', '−' + fmt(e.lamps + e.pumps))}
        ${prow('Traction (' + FL.THROTTLE[S.throttle].name + ')', '−' + fmt(e.motiveMet) + (e.motiveMet < e.motiveDemand - 1 ? ` <span class="neg">of ${fmt(e.motiveDemand)}</span>` : ''))}
        ${prow('To battery', sgn(e.powerDelta), deltaClass(e.powerDelta))}
        <div class="muted small">Train mass ${fmt(e.mass)} t · terrain ×${e.segment.motive}${lifeShort}</div>
      </div>
      <div class="cmd-block">
        <label class="check"><input type="checkbox" data-action="auto" ${S.autoRepair ? 'checked' : ''}/> Auto-maintain (keep cars above 55%, engine above 70%)</label>
      </div>
      <div class="cmd-block">
        <h4>Workshop: build a car <span class="muted">(${S.cars.length}/${FL.MAX_CARS})</span></h4>
        <div class="build-grid">${build}</div>
        <p class="tip">Click any car on the train to repair or decouple it.</p>
      </div>`;
  }

  function renderLog() {
    const el = $('#log');
    const items = S.log.slice(-60).reverse();
    el.innerHTML = items.map((l) => `<div class="log-item ${l.kind}${l.day >= S.day - 1 ? ' fresh' : ''}"><span class="log-day">D${l.day}</span>${esc(l.text)}</div>`).join('');
  }

  function renderAdvance() {
    const b = $('#advance');
    b.disabled = !!(S.over || S.pendingEvent);
    b.textContent = S.over ? 'Journey over' : S.pendingEvent ? 'Decision required' : `Advance to Day ${S.day + 1} ▶`;
  }

  // ---------- modals ----------
  function openModal(kind) {
    ui.modal = kind;
    ui.confirmDecouple = false;
    render();
  }
  function closeModal() {
    ui.modal = null;
    ui.carId = null;
    render();
  }

  function renderModal(e) {
    const wrap = $('#modal');
    const body = $('#modal-body');
    let kind = ui.modal;
    if (S.over) kind = 'over';
    else if (S.pendingEvent) kind = 'event';
    if (!kind) {
      wrap.hidden = true;
      body.className = 'modal';
      body.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    body.className = 'modal modal-' + kind;
    if (kind === 'event') body.innerHTML = eventHTML();
    else if (kind === 'over') body.innerHTML = overHTML();
    else if (kind === 'intro') body.innerHTML = introHTML();
    else if (kind === 'car') body.innerHTML = carModalHTML(e);
    else if (kind === 'confirm-new') body.innerHTML = confirmNewHTML();
  }

  function eventHTML() {
    const ev = FL.getEvent(S);
    if (!ev) return '';
    const opts = ev.options
      .map((o, i) => {
        const ok = !o.req || o.req(S, S.pendingEvent);
        return `<button class="opt ${o.kind || ''}" data-action="choose" data-i="${i}"${ok ? '' : ' disabled'}>
          <span class="opt-key">${i + 1}</span><span class="opt-text"><b>${esc(o.label)}</b><small>${esc(ok ? o.hint || '' : 'Not enough resources')}</small></span></button>`;
      })
      .join('');
    return `<div class="modal-kicker">Day ${S.day} · ${S.pendingEvent.id === 'uprising' ? 'Crisis' : 'Event'}</div>
      <h2>${esc(ev.title)}</h2><p>${esc(ev.text)}</p><div class="opts">${opts}</div>`;
  }

  function overHTML() {
    const o = S.over;
    const pop = FL.totalPop(S);
    const rating = !o.win ? '' : pop >= 250 ? 'Legendary Conductor' : pop >= 200 ? 'Steady Hand' : pop >= 150 ? 'Iron Will' : 'Pyrrhic Victory';
    return `<div class="modal-kicker">${o.win ? 'Victory' : 'The end of the line'}</div>
      <h2>${esc(o.title)}</h2><p>${esc(o.text)}</p>
      ${rating ? `<p class="rating">${rating}</p>` : ''}
      <div class="stats">
        <div><b>${S.day}</b><span>days</span></div>
        <div><b>${fmt(S.distance)}</b><span>km travelled</span></div>
        <div><b>${pop}</b><span>survivors</span></div>
        <div><b>${S.deaths}</b><span>deaths</span></div>
        <div><b>${S.births}</b><span>births</span></div>
        <div><b>${S.uprisings}</b><span>uprisings</span></div>
      </div>
      <p class="score">Score <b>${fmt(o.score)}</b></p>
      <div class="modal-actions"><button class="btn primary" data-action="new">Ride again</button></div>`;
  }

  function introHTML() {
    const hasSave = !!loadSave() && S && S.day > 1 && !S.over;
    return `<div class="modal-kicker">The seventeenth year of the Long Winter</div>
      <h2>FROSTLINE</h2>
      <p>The world froze. The only warm place left is a train that can never stop moving. The <b>Frostline</b> circles the dead planet on a single track, carrying 255 survivors packed into cars by class: the <b>Tail</b> at the back, the workers of <b>Third</b>, the clerks of <b>Second</b>, and the financiers of <b>First</b> up front, behind the Engine.</p>
      <p>The last Conductor is dead. You hold the controls now. Bring the train <b>6,000 km</b> around the circuit to Halvard Terminus.</p>
      <h3>Keep the train in balance</h3>
      <ul class="howto">
        <li><b>Rations and heat</b> for each class set their mood. Inequality breeds resentment, but First Class expects luxury.</li>
        <li>Low mood raises <b>unrest</b>. At 100 you face an uprising, and the third uprising is a revolution.</li>
        <li>If <b>First Class</b> loses faith in you (loyalty 12 or below), you are deposed. The guards are loyal to them.</li>
        <li><b>Labour:</b> assign workers to grow food, melt water, crew the engine, make parts and stand guard. Overwork hurts mood.</li>
        <li><b>Power</b> from the Engine runs heat and life support first, then traction. Mountains need far more traction. If the train <b>stalls for 3 days</b>, it freezes for good.</li>
        <li>Cars wear down. Spend <b>parts</b> to repair them, build new cars, or decouple dead weight.</li>
      </ul>
      <div class="modal-actions">
        ${hasSave ? '<button class="btn primary" data-action="close">Continue journey</button><button class="btn" data-action="new">New journey</button>' : '<button class="btn primary" data-action="close">Take the controls</button>'}
      </div>`;
  }

  function carModalHTML(e) {
    const car = S.cars.find((c) => c.id === ui.carId);
    if (!car) return '';
    const t = FL.CAR_TYPES[car.type];
    const lines = [];
    if (t.cls) {
      const k = S.classes[t.cls];
      lines.push(`Houses <b>${t.cap}</b> of ${FL.CLASS_INFO[t.cls].name} (${k.pop} aboard, ${Math.round(FL.housingCap(S, t.cls))} berths in total). Heat: ${FL.HEAT[k.heat].name}.`);
    }
    if (t.job) lines.push(`Workplace for up to <b>${t.jobCap}</b> ${FL.JOBS[t.job].name.toLowerCase()} workers (${S.jobs[t.job]} assigned across the train).`);
    if (t.food) lines.push(`Produces up to <b>${t.food}</b> food a day.`);
    if (t.heat) lines.push(`Needs ${t.heat} power a day for heating.`);
    lines.push(`Weight: ${t.weight} t. Efficiency at this condition: ${Math.round(FL.carFactor(car.cond) * 100)}%.`);
    const canRepair = car.cond < 100 && S.res.parts >= FL.REPAIR_COST;
    const decouple =
      car.type === 'engine'
        ? ''
        : ui.confirmDecouple
          ? `<button class="btn danger" data-action="decouple-yes">Yes, cut it loose</button>`
          : `<button class="btn" data-action="decouple">Decouple…</button>`;
    return `<div class="modal-kicker">Car #${car.id}</div>
      <h2>${esc(t.name)}</h2><p>${esc(t.desc)}</p>
      ${meter('Condition', car.cond, moodColor(car.cond), Math.round(car.cond) + '%')}
      <ul class="car-facts">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
      ${ui.confirmDecouple ? `<p class="neg">Decoupling is permanent. ${t.cls ? 'Residents squeeze into the remaining cars and will resent it.' : 'You lose everything this car provides.'} You salvage 15 parts.</p>` : ''}
      <div class="modal-actions">
        <button class="btn primary" data-action="repair"${canRepair ? '' : ' disabled'}>Repair +${car.type === 'engine' ? 15 : 25}% (${FL.REPAIR_COST}⚙)</button>
        ${decouple}
        <button class="btn ghost" data-action="close">Close</button>
      </div>`;
  }

  // ---------- scenery ----------
  function setScenery(e) {
    const view = $('#train-view');
    view.dataset.terrain = e.segment.tag;
    const sp = Math.max(0, S.speed);
    view.style.setProperty('--far-dur', sp < 4 ? '0s' : `${(3000 / sp).toFixed(1)}s`);
    view.style.setProperty('--near-dur', sp < 4 ? '0s' : `${(900 / sp).toFixed(1)}s`);
    view.classList.toggle('stopped', sp < 4 || !!S.over);
    snow.wind = sp / 110;
  }

  function confirmNewHTML() {
    return `<div class="modal-kicker">Day ${S.day} · ${fmt(S.distance)} km travelled</div>
      <h2>Abandon this journey?</h2>
      <p>Your current train and everyone on it will be lost, and a new journey starts from day 1.</p>
      <div class="modal-actions">
        <button class="btn danger" data-action="new-yes">Abandon and start over</button>
        <button class="btn ghost" data-action="close">Keep playing</button>
      </div>`;
  }

  function startNew() {
    S = FL.newGame();
    ui.modal = null;
    ui.trainScrolled = false;
    save();
  }

  // ---------- input ----------
  function act(action, el, ev) {
    const shift = ev && ev.shiftKey;
    switch (action) {
      case 'advance':
        if (FL.step(S)) {
          save();
          render();
          $('#log').scrollTop = 0;
        }
        return;
      case 'ration':
        S.classes[el.dataset.cls].ration = +el.dataset.v;
        break;
      case 'heat':
        S.classes[el.dataset.cls].heat = +el.dataset.v;
        break;
      case 'throttle':
        S.throttle = +el.dataset.v;
        break;
      case 'security':
        S.security = +el.dataset.v;
        break;
      case 'job':
        FL.setJob(S, el.dataset.job, S.jobs[el.dataset.job] + +el.dataset.d * (shift ? 5 : 1));
        break;
      case 'auto':
        S.autoRepair = el.checked;
        break;
      case 'build':
        FL.buildCar(S, el.dataset.type);
        break;
      case 'car':
        ui.carId = +el.dataset.id;
        openModal('car');
        return;
      case 'repair':
        FL.repairCar(S, ui.carId);
        break;
      case 'decouple':
        ui.confirmDecouple = true;
        break;
      case 'decouple-yes':
        FL.decoupleCar(S, ui.carId);
        save();
        closeModal();
        return;
      case 'choose':
        FL.resolveEvent(S, +el.dataset.i);
        break;
      case 'help':
        openModal('intro');
        return;
      case 'close':
        closeModal();
        return;
      case 'new':
        if (S && !S.over && S.day > 1 && ui.modal !== 'intro') {
          openModal('confirm-new');
          return;
        }
        startNew();
        break;
      case 'new-yes':
        startNew();
        break;
      default:
        return;
    }
    save();
    render();
  }

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el || el.disabled) return;
    if (el.type === 'checkbox') return; // handled by change
    act(el.dataset.action, el, ev);
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (el && el.type === 'checkbox') act(el.dataset.action, el, ev);
  });
  document.addEventListener('toggle', (ev) => {
    const d = ev.target;
    if (d.dataset && d.dataset.why) d.open ? ui.openWhy.add(d.dataset.why) : ui.openWhy.delete(d.dataset.why);
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, textarea, select')) return;
    if (S.pendingEvent && !S.over && /^[1-9]$/.test(ev.key)) {
      const btn = document.querySelector(`[data-action="choose"][data-i="${+ev.key - 1}"]`);
      if (btn && !btn.disabled) act('choose', btn, ev);
      return;
    }
    if (ev.key === 'Escape' && (ui.modal === 'car' || ui.modal === 'intro' || ui.modal === 'confirm-new')) return closeModal();
    if ((ev.key === ' ' || ev.key === 'Enter') && !ui.modal && !S.pendingEvent && !S.over) {
      if (ev.target.closest('button') && ev.key === 'Enter') return;
      ev.preventDefault();
      act('advance', null, ev);
    }
  });
  $('#modal').addEventListener('click', (ev) => {
    if (ev.target.id === 'modal' && (ui.modal === 'car' || ui.modal === 'intro' || ui.modal === 'confirm-new') && !S.pendingEvent && !S.over) closeModal();
  });

  // ---------- snow ----------
  const snow = { wind: 0.6, flakes: [] };
  function initSnow() {
    const cv = $('#snow');
    const ctx = cv.getContext('2d');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function resize() {
      cv.width = window.innerWidth;
      cv.height = window.innerHeight;
      const n = Math.round((cv.width * cv.height) / (reduce ? 40000 : 9000));
      snow.flakes = Array.from({ length: n }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height, r: Math.random() * 1.8 + 0.4, v: Math.random() * 0.6 + 0.3 }));
    }
    resize();
    window.addEventListener('resize', resize);
    function frame() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = 'rgba(230,240,255,0.75)';
      for (const f of snow.flakes) {
        f.y += f.v * (reduce ? 0.3 : 1);
        f.x -= (0.3 + snow.wind * 3.5) * f.r * (reduce ? 0.3 : 1);
        if (f.y > cv.height) f.y = -2;
        if (f.x < -2) f.x = cv.width + 2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    frame();
  }

  // ---------- boot ----------
  S = loadSave() || FL.newGame();
  ui.modal = 'intro';
  initSnow();
  render();
})();
