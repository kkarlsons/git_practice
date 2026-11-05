/* FROSTLINE — HUD, drawers, modals and input on top of the map. */
(function () {
  const FL = globalThis.FL;
  const SAVE_KEY = 'frostline-save-v1';
  const $ = (sel, root = document) => root.querySelector(sel);

  let S = null;
  const ui = {
    modal: null, carId: null, confirmDecouple: false, drawer: null, cls: 'tail',
    running: true, speed: 1, logSeen: 0, following: true, clockText: '',
  };

  // ---------- icons ----------
  const ICON = {
    food: '<path d="M12 21V9"/><path d="M12 9c-3 0-4.5-2-4.5-5 3 0 4.5 2 4.5 5Zm0 0c3 0 4.5-2 4.5-5-3 0-4.5 2-4.5 5Zm0 5c-3 0-4.5-2-4.5-5 3 0 4.5 2 4.5 5Zm0 0c3 0 4.5-2 4.5-5-3 0-4.5 2-4.5 5Z"/>',
    water: '<path d="M12 3c3 4.5 6 8 6 11.2a6 6 0 0 1-12 0C6 11 9 7.5 12 3Z"/>',
    power: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/>',
    parts: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    souls: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.1c3 .3 5.4 2.5 5.4 5.9"/>',
    speed: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4.5-6"/>',
    labour: '<path d="m14 3 7 7-3 3-7-7Z"/><path d="M12.5 8.5 4 17l3 3 8.5-8.5"/>',
    engine: '<path d="M3 17V9h8V5h4v4h3l3 4v4Z"/><circle cx="7" cy="18.5" r="1.8"/><circle cx="17" cy="18.5" r="1.8"/>',
    train: '<rect x="4" y="3.5" width="16" height="13" rx="3"/><path d="M4 10.5h16M8 21l2-4.5m6 4.5-2-4.5"/>',
    log: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5Z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7.5h6M9 11h6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6M12 16.8v.2"/>',
    restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4v4h4"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5m0 14v2.5M2.5 12H5m14 0h2.5M5.3 5.3l1.8 1.8m9.8 9.8 1.8 1.8M5.3 18.7l1.8-1.8m9.8-9.8 1.8-1.8"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    play: '<path class="fill" d="M7 4.5v15L19.5 12Z"/>',
    pause: '<path class="fill" d="M6.5 4.5h4v15h-4zm7 0h4v15h-4z"/>',
    next: '<path class="fill" d="M5 4.5v15L15 12Z"/><path d="M18 4.5v15"/>',
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

  // ---------- formatting ----------
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const sgn = (n, d = 0) => {
    const v = Number(n.toFixed(d));
    return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
  };
  const moodColor = (m) => `hsl(${Math.round((m / 100) * 130)}, 70%, 55%)`;
  const dc = (d) => (d > 0.5 ? 'pos' : d < -0.5 ? 'neg' : 'zero');
  const shortName = (c) => FL.CLASS_INFO[c].name.replace(' Class', '');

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
    // Tell the map how far the train will have rolled by midnight.
    FL.Map.setPlan(Math.min(FL.ROUTE_TOTAL, S.distance + Math.max(0, e.speedNext)));
    renderTop(e);
    renderClassHud(e);
    renderWarnings(e);
    renderRegion(e);
    renderDock(e);
    renderDrawer(e);
    renderTime();
    renderModal(e);
  }

  function renderTop(e) {
    $('#day').innerHTML = `Day <b>${S.day}</b><span class="clock" id="clock">${ui.clockText}</span>`;
    const r = S.res;
    const pill = (icon, label, value, delta, title, warn) =>
      `<div class="pill${warn ? ' warn' : ''}" title="${esc(title)}">${ic(icon)}<span class="pill-main"><span class="pill-lbl">${label}</span><span class="pill-val">${value}</span></span>${delta != null ? `<span class="pill-d ${dc(delta)}">${sgn(delta)}</span>` : ''}</div>`;
    const left = (stock, d) => (d < -0.5 ? `about ${Math.floor(stock / -d)} days left` : 'stable or growing');
    $('#resources').innerHTML = [
      pill('food', 'Food', fmt(r.food), e.foodDelta, `Food: ${left(r.food, e.foodDelta)}`, e.foodDelta < 0 && r.food / -e.foodDelta < 6),
      pill('water', 'Water', fmt(r.water), e.waterDelta, `Water: ${left(r.water, e.waterDelta)}`, e.waterDelta < 0 && r.water / -e.waterDelta < 6),
      pill('power', 'Battery', `${fmt(r.power)}<small>/${FL.BATTERY_CAP}</small>`, e.powerDelta, 'Stored power. The engine fills it; heating and traction drain it.', r.power < 40 && e.powerDelta < 0),
      pill('parts', 'Parts', fmt(r.parts), e.partsProd, `Spare parts. A repair costs ${FL.REPAIR_COST}.`, false),
      pill('souls', 'Souls', fmt(e.pop), null, `${e.workforce} of them can work`, false),
      pill('speed', 'Speed', `${Math.round(S.speed)}<small> km/d</small>`, null, `Heading toward ${Math.round(e.speedNext)} km/day`, S.speed < 30),
    ].join('');
  }

  function renderClassHud(e) {
    $('#class-hud').innerHTML = FL.CLASSES.map((c) => {
      const k = S.classes[c];
      const second = c === 'first' ? k.mood : k.unrest;
      const danger = c === 'first' ? k.mood < 30 : k.unrest > 65;
      const secondColor = c === 'first' ? '#e0b65a' : '#ff6b6b';
      const tip = c === 'first' ? `Mood ${Math.round(k.mood)}. Below 12 they depose you.` : `Mood ${Math.round(k.mood)}, unrest ${Math.round(k.unrest)}. At 100 they rise up.`;
      return `<button class="cls-chip cc-${c}${danger ? ' danger' : ''}" data-action="open-class" data-cls="${c}" title="${esc(tip)}">
        <span class="cls-top"><span class="cls-name">${shortName(c)}</span><span class="cls-pop">${k.pop}</span></span>
        <span class="mini"><i style="width:${k.mood}%;background:${moodColor(k.mood)}"></i></span>
        <span class="mini thin"><i style="width:${second}%;background:${secondColor}"></i></span>
      </button>`;
    }).join('');
  }

  function renderWarnings(e) {
    const w = [];
    const C = S.classes;
    if (S.stalledDays > 0) w.push(['bad', `Stalled ${S.stalledDays}/3`]);
    const eng = S.cars.find((c) => c.type === 'engine');
    if (eng && eng.cond < 40) w.push(['bad', `Engine ${Math.round(eng.cond)}%`]);
    if (e.lifeMet < 1) w.push(['bad', 'Life support short of power']);
    else if (e.speedTarget < 30) w.push(['warn', 'Too little power to move']);
    if (C.first.mood < 30) w.push(['bad', 'First Class plotting']);
    for (const c of ['tail', 'third', 'second']) if (C[c].unrest > 75) w.push(['bad', `${shortName(c)} about to rise`]);
    $('#warnings').innerHTML = w.slice(0, 4).map(([k, t]) => `<span class="chip ${k}">${esc(t)}</span>`).join('');
  }

  function renderRegion(e) {
    const si = FL.segIndexAt(S.distance);
    let start = 0;
    for (let i = 0; i < si; i++) start += FL.ROUTE[i].len;
    const g = FL.ROUTE[si];
    const pct = ((S.distance - start) / g.len) * 100;
    $('#region').innerHTML = `
      <div class="region-name">${esc(g.name)}</div>
      <div class="region-desc">${esc(g.desc)}</div>
      <div class="region-bar"><i style="width:${pct}%"></i></div>
      <div class="region-foot"><span>${fmt(start + g.len - S.distance)} km to station</span><span>${fmt(S.distance)} / ${fmt(FL.ROUTE_TOTAL)} km</span></div>`;
    $('#follow-btn').classList.toggle('on', ui.following);
  }

  const TABS = [
    { id: 'passengers', label: 'Passengers', icon: 'souls' },
    { id: 'labour', label: 'Labour', icon: 'labour' },
    { id: 'engine', label: 'Engine', icon: 'engine' },
    { id: 'train', label: 'Train', icon: 'train' },
    { id: 'log', label: 'Log', icon: 'log' },
  ];
  function badgeFor(id, e) {
    const C = S.classes;
    if (id === 'passengers') return ['tail', 'third', 'second'].some((c) => C[c].unrest > 65) || C.first.mood < 30 ? ['bad', '!'] : null;
    if (id === 'labour') return e.idle > 0 ? ['info', e.idle] : null;
    if (id === 'engine') return e.lifeMet < 1 || e.speedTarget < 30 ? ['bad', '!'] : null;
    if (id === 'train') {
      const n = S.cars.filter((c) => c.cond < 40).length;
      return n ? ['warn', n] : null;
    }
    if (id === 'log') {
      const n = S.log.length - ui.logSeen;
      return n > 0 ? ['info', Math.min(n, 99)] : null;
    }
    return null;
  }
  function renderDock(e) {
    $('#dock').innerHTML = TABS.map((t) => {
      const b = badgeFor(t.id, e);
      return `<button class="dock-btn${ui.drawer === t.id ? ' on' : ''}" data-action="tab" data-tab="${t.id}" aria-pressed="${ui.drawer === t.id}">
        ${ic(t.icon)}<span>${t.label}</span>${b ? `<em class="badge ${b[0]}">${b[1]}</em>` : ''}</button>`;
    }).join('');
  }

  function renderTime() {
    const p = $('#play');
    p.innerHTML = ui.running ? `${ic('pause')}<span>Pause</span>` : `${ic('play')}<span>Play</span>`;
    p.classList.toggle('paused', !ui.running);
    p.disabled = !!S.over;
    $('#speed').innerHTML = [1, 2, 4]
      .map((r) => `<button class="seg-btn${ui.speed === r ? ' on' : ''}" data-action="speed" data-v="${r}" aria-label="Speed ${r}x">${r}×</button>`)
      .join('');
    const b = $('#advance');
    b.disabled = !!(S.over || S.pendingEvent || FL.Map.clock.ff);
    b.innerHTML = S.over ? 'Journey over' : S.pendingEvent ? 'Decide first' : `${ic('next')}<span>Next day</span>`;
    $('#sound').innerHTML = ic(FL.Audio.enabled ? 'sound' : 'mute');
    $('#sound').classList.toggle('on', FL.Audio.enabled);
  }

  function clockLabel(t) {
    const mins = Math.floor((t * 24 * 60) / 10) * 10;
    const hh = String(Math.floor(mins / 60) % 24).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const dark = t < 0.15 || t > 0.85;
    return `${ic(dark ? 'moon' : 'sun')}${hh}:${mm}`;
  }
  function onTick(t) {
    const txt = clockLabel(t);
    if (txt === ui.clockText) return;
    ui.clockText = txt;
    const el = $('#clock');
    if (el) el.innerHTML = txt;
  }

  // ---------- drawers ----------
  function seg(action, cls, options, current, tip) {
    return `<div class="seg-group">${options
      .map((o, i) => `<button class="seg-btn${i === current ? ' on' : ''}" data-action="${action}" data-cls="${cls}" data-v="${i}"${tip ? ` title="${esc(tip(i))}"` : ''}>${esc(o.name)}</button>`)
      .join('')}</div>`;
  }
  function meter(label, value, color, right) {
    return `<div class="meter"><div class="meter-top"><span>${label}</span><span>${right}</span></div><div class="meter-bar"><i style="width:${FL.clamp(value, 0, 100)}%;background:${color}"></i></div></div>`;
  }

  function passengersHTML(e) {
    const tabs = FL.CLASSES.map((c) => `<button class="ctab cc-${c}${ui.cls === c ? ' on' : ''}" data-action="pick-class" data-cls="${c}"><i style="background:${moodColor(S.classes[c].mood)}"></i>${shortName(c)}</button>`).join('');
    const c = ui.cls;
    const k = S.classes[c];
    const info = FL.CLASS_INFO[c];
    const tgt = e.moodTarget[c];
    const arrow = tgt > k.mood + 1 ? '▲' : tgt < k.mood - 1 ? '▼' : '■';
    const second =
      c === 'first'
        ? meter('Loyalty', k.mood, moodColor(k.mood), k.mood < 30 ? '<span class="neg">coup risk</span>' : `guards at ${Math.round(e.loyalty * 100)}%`)
        : meter('Unrest', k.unrest, `hsl(${Math.round(40 - k.unrest * 0.4)},85%,55%)`, `${Math.round(k.unrest)} <span class="${e.unrestDelta[c] > 0 ? 'neg' : 'pos'}">${sgn(e.unrestDelta[c], 1)}/day</span>`);
    const why = e.mood[c].map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${sgn(v)}</b></li>`).join('');
    return `<div class="ctabs">${tabs}</div>
      <div class="cdetail cc-${c}">
        <div class="cd-head"><h3>${info.name}</h3><span class="muted">${k.pop} people · ${Math.round(FL.housingCap(S, c))} berths</span></div>
        <p class="muted small">${esc(info.blurb)}</p>
        ${meter('Mood', k.mood, moodColor(k.mood), `${Math.round(k.mood)} <span class="muted">${arrow} ${Math.round(tgt)}</span>`)}
        ${second}
        <div class="row"><span class="lbl">Rations <span class="muted">${Math.round(e.foodNeedBy[c])} food</span></span>${seg('ration', c, FL.RATIONS, k.ration)}</div>
        <div class="row"><span class="lbl">Heat</span>${seg('heat', c, FL.HEAT, k.heat, (i) => FL.HEAT[i].cost + ' power per car')}</div>
        <h4>What drives their mood</h4>
        <ul class="why">${why}<li class="why-total"><span>Mood drifts toward</span><b>${Math.round(tgt)}</b></li></ul>
      </div>`;
  }

  function labourHTML(e) {
    const out = {
      greenhouse: `${fmt(e.foodProd)} food`,
      water: `${fmt(e.waterProd)} water`,
      engine: `${Math.round(e.crewF * 100)}% output`,
      workshop: `${e.partsProd.toFixed(1)} parts`,
      security: `−${e.suppression.toFixed(1)} unrest`,
    };
    const rows = FL.JOB_ORDER.map((j) => `<div class="job">
        <div class="job-info"><div class="job-name">${FL.JOBS[j].name} <span class="out">${out[j]}</span></div><div class="muted small">${esc(FL.JOBS[j].desc)}</div></div>
        <div class="stepper">
          <button class="step" data-action="job" data-job="${j}" data-d="-1" aria-label="Fewer ${FL.JOBS[j].name} workers">${ic('minus')}</button>
          <span class="step-v">${S.jobs[j]}<small>/${e.jobCap[j]}</small></span>
          <button class="step" data-action="job" data-job="${j}" data-d="1" aria-label="More ${FL.JOBS[j].name} workers">${ic('plus')}</button>
        </div></div>`).join('');
    const pct = Math.round(e.intensity * 100);
    return `<div class="summary">
        <div><b>${e.totalAssigned}</b> of ${e.workforce} workers on shift, <b>${e.idle}</b> resting</div>
        ${meter('Shift load', pct, e.intensity > 0.9 ? '#ff6b6b' : e.intensity < 0.75 ? '#79d98f' : '#ffc857', e.intensity > 0.9 ? '<span class="neg">overworked</span>' : e.intensity < 0.75 ? '<span class="pos">rest shifts</span>' : 'steady')}
        <div class="muted small">Morale multiplies all output: ×${e.prodF.toFixed(2)}. Shift+click moves 5.</div>
      </div>${rows}`;
  }

  function engineHTML(e) {
    const prow = (l, v, cls) => `<div class="prow ${cls || ''}"><span>${l}</span><b>${v}</b></div>`;
    return `<div class="row"><span class="lbl">Throttle</span>${seg('throttle', '', FL.THROTTLE, S.throttle)}</div>
      <p class="muted small">Faster means fewer days on the line, but more traction power and engine wear.</p>
      <div class="row"><span class="lbl">Security</span>${seg('security', '', FL.SECURITY, S.security)}</div>
      <p class="muted small">Crackdowns suppress unrest twice as hard and make the lower classes miserable.</p>
      <h4>Power budget today</h4>
      ${prow('Engine output', fmt(e.output))}
      ${prow(`Heating (cold ×${(e.segment.heat * e.coldF).toFixed(2)})`, '−' + fmt(e.heating))}
      ${prow('Lamps and pumps', '−' + fmt(e.lamps + e.pumps))}
      ${prow(`Traction (terrain ×${e.segment.motive})`, '−' + fmt(e.motiveMet) + (e.motiveMet < e.motiveDemand - 1 ? ` <span class="neg">of ${fmt(e.motiveDemand)}</span>` : ''))}
      ${prow('Into the battery', sgn(e.powerDelta), dc(e.powerDelta))}
      ${e.lifeMet < 1 ? `<p class="neg small">Life support only at ${Math.round(e.lifeMet * 100)}%. People are freezing.</p>` : ''}
      <p class="muted small">Train mass ${fmt(e.mass)} t. Heating and life support take power first; traction gets the rest.</p>`;
  }

  function trainHTML(e) {
    const cars = S.cars.map((car) => {
      const t = FL.CAR_TYPES[car.type];
      const can = car.cond < 100 && S.res.parts >= FL.REPAIR_COST;
      return `<div class="car-row">
        <span class="swatch" style="background:${FL.Map.CAR_COLORS[car.type]}"></span>
        <button class="car-link" data-action="car" data-id="${car.id}">${esc(t.short)}</button>
        <span class="cond"><i style="width:${car.cond}%;background:${moodColor(car.cond)}"></i></span>
        <span class="cond-v${car.cond <= 0 ? ' neg' : ''}">${car.cond <= 0 ? 'broken' : Math.round(car.cond) + '%'}</span>
        <button class="mini-btn" data-action="repair-id" data-id="${car.id}"${can ? '' : ' disabled'}>Repair</button>
      </div>`;
    }).join('');
    const build = FL.BUILDABLE.map((type) => {
      const t = FL.CAR_TYPES[type];
      const why = FL.canBuild(S, type);
      return `<button class="build" data-action="build" data-type="${type}"${why ? ' disabled' : ''} title="${esc(why || t.desc)}"><span>${esc(t.short)}</span><small>${t.cost}</small></button>`;
    }).join('');
    return `<label class="check"><input type="checkbox" id="auto-repair" data-action="autorepair" ${S.autoRepair ? 'checked' : ''}/> Auto-maintain: keep cars above 55% and the engine above 70%</label>
      <h4>Cars, engine first <span class="muted">${S.cars.length}/${FL.MAX_CARS}</span></h4>
      <div class="car-list">${cars}</div>
      <h4>Build a car <span class="muted">cost in parts, you have ${fmt(S.res.parts)}</span></h4>
      <div class="build-grid">${build}</div>
      <p class="muted small">Click a car here or on the map to inspect or decouple it.</p>`;
  }

  function logHTML() {
    return `<div class="log">${S.log.slice(-80).reverse().map((l) => `<div class="log-item ${l.kind}"><span class="log-day">D${l.day}</span>${esc(l.text)}</div>`).join('')}</div>`;
  }

  function renderDrawer(e) {
    const d = $('#drawer');
    $('#game').classList.toggle('drawer-open', !!ui.drawer);
    if (!ui.drawer) {
      d.hidden = true;
      return;
    }
    d.hidden = false;
    const tab = TABS.find((t) => t.id === ui.drawer);
    $('#drawer-title').innerHTML = `${ic(tab.icon)}${tab.label}`;
    const body = $('#drawer-body');
    const html = { passengers: passengersHTML, labour: labourHTML, engine: engineHTML, train: trainHTML, log: logHTML }[ui.drawer](e);
    body.innerHTML = html;
    if (ui.drawer === 'log') ui.logSeen = S.log.length;
  }

  // ---------- modals ----------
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
    body.innerHTML = { event: eventHTML, over: overHTML, intro: introHTML, car: () => carHTML(e), 'confirm-new': confirmNewHTML }[kind]();
  }

  function eventHTML() {
    const ev = FL.getEvent(S);
    if (!ev) return '';
    const crisis = S.pendingEvent.id === 'uprising';
    const opts = ev.options.map((o, i) => {
      const ok = !o.req || o.req(S, S.pendingEvent);
      return `<button class="opt ${o.kind || ''}" data-action="choose" data-i="${i}"${ok ? '' : ' disabled'}>
          <span class="opt-key">${i + 1}</span><span class="opt-text"><b>${esc(o.label)}</b><small>${esc(ok ? o.hint || '' : 'Not enough resources')}</small></span></button>`;
    }).join('');
    return `<div class="ev-band ${crisis ? 'crisis' : ''}"><span>${crisis ? 'Crisis' : 'Event'}</span><span>Day ${S.day} · ${esc(FL.currentSegment(S).name)}</span></div>
      <h2>${esc(ev.title)}</h2><p>${esc(ev.text)}</p><div class="opts">${opts}</div>`;
  }

  function overHTML() {
    const o = S.over;
    const pop = FL.totalPop(S);
    const rating = !o.win ? '' : pop >= 250 ? 'Legendary Conductor' : pop >= 200 ? 'Steady Hand' : pop >= 150 ? 'Iron Will' : 'Pyrrhic Victory';
    return `<div class="ev-band ${o.win ? 'win' : 'crisis'}"><span>${o.win ? 'Victory' : 'The end of the line'}</span><span>Day ${S.day}</span></div>
      <h2>${esc(o.title)}</h2><p>${esc(o.text)}</p>
      ${rating ? `<p class="rating">${rating}</p>` : ''}
      <div class="stats">
        <div><b>${S.day}</b><span>days</span></div>
        <div><b>${fmt(S.distance)}</b><span>km</span></div>
        <div><b>${pop}</b><span>survivors</span></div>
        <div><b>${S.deaths}</b><span>deaths</span></div>
        <div><b>${S.births}</b><span>births</span></div>
        <div><b>${S.uprisings}</b><span>uprisings</span></div>
      </div>
      <p class="score">Score <b>${fmt(o.score)}</b></p>
      <div class="modal-actions"><button class="btn primary" data-action="new-yes">Ride again</button></div>`;
  }

  function introHTML() {
    const resume = S && S.day > 1 && !S.over;
    return `<div class="intro-title">FROSTLINE</div>
      <div class="intro-sub">Seventeenth year of the Long Winter</div>
      <p>The world froze. The last warm place is a train that can never stop. It circles the dead planet on one loop of track, with 255 survivors packed in by class: the <b class="t-tail">Tail</b>, the workers of <b class="t-third">Third</b>, the clerks of <b class="t-second">Second</b> and the financiers of <b class="t-first">First</b>.</p>
      <p>You are the new Conductor. Bring the train <b>6,000 km</b> around the loop to Halvard Terminus.</p>
      <div class="howto">
        <div><b>Time rolls on</b> and the train never stops. Each night marks a new day. <b>Space</b> pauses, <b>Next day</b> skips ahead, and decisions pause the clock.</div>
        <div><b>Passengers:</b> rations and heat set each class's mood. Low mood breeds unrest. The third uprising is a revolution.</div>
        <div><b>First Class</b> commands the guards. Lose their loyalty and you are deposed.</div>
        <div><b>Labour</b> grows food, melts water, crews the engine and makes parts.</div>
        <div><b>Engine:</b> mountains drain power. If the train stalls for 3 days, it freezes for good.</div>
        <div><b>Map:</b> drag to pan, scroll or pinch to zoom, click a car to inspect it.</div>
      </div>
      <div class="modal-actions">
        <button class="btn primary" data-action="close">${resume ? `Continue from day ${S.day}` : 'Take the controls'}</button>
        ${resume ? '<button class="btn ghost" data-action="new-yes">Start a new journey</button>' : ''}
      </div>`;
  }

  function carHTML() {
    const car = S.cars.find((c) => c.id === ui.carId);
    if (!car) return '';
    const t = FL.CAR_TYPES[car.type];
    const lines = [];
    if (t.cls) {
      const k = S.classes[t.cls];
      lines.push(`Houses <b>${t.cap}</b> of ${FL.CLASS_INFO[t.cls].name} (${k.pop} aboard, ${Math.round(FL.housingCap(S, t.cls))} berths in total). Heat: ${FL.HEAT[k.heat].name}.`);
    }
    if (t.job) lines.push(`Room for <b>${t.jobCap}</b> ${FL.JOBS[t.job].name.toLowerCase()} workers (${S.jobs[t.job]} assigned on the train).`);
    if (t.food) lines.push(`Produces up to <b>${t.food}</b> food a day.`);
    if (t.heat) lines.push(`Needs ${t.heat} power a day for heating.`);
    lines.push(`Weighs ${t.weight} t. Working at ${Math.round(FL.carFactor(car.cond) * 100)}% efficiency.`);
    const canRepair = car.cond < 100 && S.res.parts >= FL.REPAIR_COST;
    const decouple = car.type === 'engine' ? '' : ui.confirmDecouple ? '<button class="btn danger" data-action="decouple-yes">Yes, cut it loose</button>' : '<button class="btn ghost" data-action="decouple">Decouple</button>';
    return `<div class="ev-band"><span>Car #${car.id}</span><span>${Math.round(car.cond)}% condition</span></div>
      <h2><span class="swatch big" style="background:${FL.Map.CAR_COLORS[car.type]}"></span>${esc(t.name)}</h2><p>${esc(t.desc)}</p>
      ${meter('Condition', car.cond, moodColor(car.cond), Math.round(car.cond) + '%')}
      <ul class="facts">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
      ${ui.confirmDecouple ? `<p class="neg">Decoupling is permanent. ${t.cls ? 'Its residents squeeze into the other cars and resent it.' : 'You lose everything this car provides.'} You salvage 15 parts.</p>` : ''}
      <div class="modal-actions">
        <button class="btn primary" data-action="repair"${canRepair ? '' : ' disabled'}>Repair +${car.type === 'engine' ? 15 : 25}% · ${FL.REPAIR_COST} parts</button>
        ${decouple}
        <button class="btn ghost" data-action="close">Close</button>
      </div>`;
  }

  function confirmNewHTML() {
    return `<div class="ev-band crisis"><span>New journey</span><span>Day ${S.day}</span></div>
      <h2>Abandon this journey?</h2>
      <p>Your train and everyone on it will be lost, and a new journey starts from day 1.</p>
      <div class="modal-actions">
        <button class="btn danger" data-action="new-yes">Abandon and start over</button>
        <button class="btn ghost" data-action="close">Keep playing</button>
      </div>`;
  }

  // ---------- day flow ----------
  function snapshot() {
    return { food: S.res.food, water: S.res.water, parts: S.res.parts, deaths: S.deaths, births: S.births, log: S.log.length };
  }

  // The map calls this when its clock reaches midnight: simulate the day that just ended.
  function onMidnight() {
    const before = snapshot();
    FL.step(S);
    save();
    FL.Map.clearFloats();
    dayFeedback(before);
    render();
    if (S.over) FL.Audio.chime(S.over.win ? 'win' : 'lose');
    else if (S.pendingEvent) FL.Audio.chime(S.pendingEvent.id === 'uprising' ? 'crisis' : 'event');
    else FL.Audio.chime('day');
  }
  const canRun = () => ui.running && !S.over && !S.pendingEvent && !ui.modal && document.visibilityState !== 'hidden';

  function nextDay() {
    if (S.over || S.pendingEvent || ui.modal) return;
    ui.running = true;
    FL.Map.fastForward();
    renderTime();
  }

  function dayFeedback(b) {
    const f = [];
    const dead = S.deaths - b.deaths, born = S.births - b.births;
    if (dead > 0) f.push([`−${dead} ${dead === 1 ? 'soul' : 'souls'}`, '#ff8a80']);
    if (born > 0) f.push([`+${born} born`, '#9be7a9']);
    const d = (k, name, pos, neg) => {
      const v = Math.round(S.res[k] - b[k]);
      if (Math.abs(v) >= 1) f.push([`${v > 0 ? '+' : '−'}${Math.abs(v)} ${name}`, v > 0 ? pos : neg]);
    };
    d('food', 'food', '#ffd28a', '#ffb3a7');
    d('water', 'water', '#a8dcff', '#ffb3a7');
    d('parts', 'parts', '#e7d3b5', '#ffb3a7');
    f.slice(0, 5).forEach(([t, c], i) => FL.Map.float(t, c, i));
    const fresh = S.log.slice(b.log).filter((l) => !/^Day \d+:/.test(l.text));
    for (const l of fresh.slice(-3)) toast(l.text, l.kind);
  }

  function toast(text, kind) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.textContent = text;
    box.prepend(el);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 500);
    }, 6500);
  }

  // ---------- input ----------
  function openModal(kind) {
    ui.modal = kind;
    ui.confirmDecouple = false;
    render();
  }
  function closeModal() {
    ui.modal = null;
    ui.carId = null;
    FL.Map.selectedId = null;
    render();
  }
  function startNew() {
    S = FL.newGame();
    ui.modal = null;
    ui.logSeen = 0;
    ui.drawer = null;
    ui.running = true;
    FL.Map.syncHead(S.distance, 0.3);
    save();
  }

  function act(action, el, ev) {
    const shift = ev && ev.shiftKey;
    switch (action) {
      case 'advance':
        nextDay();
        return;
      case 'play':
        ui.running = !ui.running;
        renderTime();
        return;
      case 'speed':
        ui.speed = +el.dataset.v;
        FL.Map.setRate(ui.speed);
        renderTime();
        return;
      case 'sound':
        FL.Audio.setMuted(FL.Audio.enabled);
        FL.Audio.start();
        renderTime();
        return;
      case 'tab':
        ui.drawer = ui.drawer === el.dataset.tab ? null : el.dataset.tab;
        break;
      case 'close-drawer':
        ui.drawer = null;
        break;
      case 'open-class':
      case 'pick-class':
        ui.cls = el.dataset.cls;
        ui.drawer = 'passengers';
        break;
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
      case 'autorepair':
        S.autoRepair = el.checked;
        break;
      case 'build':
        FL.buildCar(S, el.dataset.type);
        break;
      case 'repair-id':
        FL.repairCar(S, +el.dataset.id);
        break;
      case 'car':
        ui.carId = +el.dataset.id;
        FL.Map.selectedId = ui.carId;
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
        save();
        render();
        return;
      case 'help':
        openModal('intro');
        return;
      case 'close':
        closeModal();
        return;
      case 'new':
        if (S && !S.over && S.day > 1) {
          openModal('confirm-new');
          return;
        }
        startNew();
        break;
      case 'new-yes':
        startNew();
        break;
      case 'zoom-in':
        FL.Map.zoomBy(1.25);
        return;
      case 'zoom-out':
        FL.Map.zoomBy(0.8);
        return;
      case 'follow':
        FL.Map.follow();
        return;
      default:
        return;
    }
    save();
    render();
  }

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el || el.disabled || el.type === 'checkbox') return;
    act(el.dataset.action, el, ev);
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (el && el.type === 'checkbox') act(el.dataset.action, el, ev);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest('input, textarea, select')) return;
    if (S.pendingEvent && !S.over && /^[1-9]$/.test(ev.key)) {
      const btn = document.querySelector(`[data-action="choose"][data-i="${+ev.key - 1}"]`);
      if (btn && !btn.disabled) act('choose', btn, ev);
      return;
    }
    if (ev.key === 'Escape') {
      if (ui.modal) return closeModal();
      if (ui.drawer) {
        ui.drawer = null;
        return render();
      }
    }
    if (ev.key === 'm' || ev.key === 'M') return act('sound', null, ev);
    if (ui.modal || S.pendingEvent || S.over) return;
    if (ev.key === ' ') {
      ev.preventDefault();
      act('play', null, ev);
    } else if (ev.key === 'n' || ev.key === 'N' || (ev.key === 'Enter' && !ev.target.closest('button'))) {
      ev.preventDefault();
      nextDay();
    }
  });
  $('#modal').addEventListener('click', (ev) => {
    if (ev.target.id === 'modal' && ['car', 'intro', 'confirm-new'].includes(ui.modal)) closeModal();
  });

  // ---------- boot ----------
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = ic(el.dataset.icon) + el.innerHTML;
  S = loadSave() || FL.newGame();
  ui.logSeen = S.log.length;
  ui.modal = 'intro';
  FL.Map.init({
    canvas: $('#map'),
    minimap: $('#minimap'),
    getState: () => S,
    onCarClick: (id) => act('car', { dataset: { id } }),
    onFollowChange: (f) => {
      ui.following = f;
      const b = $('#follow-btn');
      if (b) b.classList.toggle('on', f);
    },
    onReady: () => $('#loading').classList.add('gone'),
    canRun,
    onMidnight,
    onTick,
  });
  FL.Map.syncHead(S.distance, 0.3);
  // Browsers only allow sound after the player interacts with the page.
  const wake = () => {
    if (FL.Audio.enabled) FL.Audio.start();
  };
  document.addEventListener('pointerdown', wake);
  document.addEventListener('keydown', wake);
  render();
})();
