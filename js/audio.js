/* FROSTLINE — generated ambience: wind, train rumble, rail clacks, a night drone and bells. No audio files. */
(function () {
  const FL = (globalThis.FL = globalThis.FL || {});
  const PREF = 'frostline-sound';
  const A = (FL.Audio = { enabled: true, started: false });
  try {
    if (localStorage.getItem(PREF) === '0') A.enabled = false;
  } catch (e) { /* storage unavailable */ }

  let ac, master, whiteBuf;
  let windGain, windFilter, howlGain, howlFilter, rumbleGain, rumbleFilter, droneGain, droneFilter, clackBus;
  let lastUpdate = 0, gust = 0.5, pxAcc = 0, lastClack = 0;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function noise(type) {
    const len = ac.sampleRate * 3;
    const b = ac.createBuffer(1, len, ac.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return b;
  }
  function loop(buf, dest) {
    const s = ac.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(dest);
    s.start(0, Math.random() * 2);
    return s;
  }
  function filter(type, freq, q) {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    if (q != null) f.Q.value = q;
    return f;
  }
  function gain(v, dest) {
    const g = ac.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }

  // Call from a click or key press: browsers only allow sound after the player interacts.
  A.start = function () {
    if (A.started) {
      if (ac && ac.state === 'suspended') ac.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
    } catch (e) {
      return;
    }
    A.started = true;
    const comp = ac.createDynamicsCompressor();
    comp.connect(ac.destination);
    master = gain(A.enabled ? 0.9 : 0, comp);
    whiteBuf = noise('white');
    const brown = noise('brown');

    // Wind: band-passed noise whose pitch and loudness drift with gusts.
    windGain = gain(0, master);
    windFilter = filter('bandpass', 500, 0.7);
    windFilter.connect(windGain);
    loop(whiteBuf, windFilter);
    // A thin howl riding on top of the wind.
    howlGain = gain(0, master);
    howlFilter = filter('bandpass', 320, 9);
    howlFilter.connect(howlGain);
    loop(whiteBuf, howlFilter);
    // Faint high hiss of blown snow.
    const hissF = filter('highpass', 5000);
    hissF.connect(gain(0.012, master));
    loop(whiteBuf, hissF);

    // Rumble of the wheels: low brown noise, louder the faster the train goes.
    rumbleGain = gain(0, master);
    rumbleFilter = filter('lowpass', 140, 0.7);
    rumbleFilter.connect(rumbleGain);
    loop(brown, rumbleFilter);

    // A cold, low drone that swells at night.
    droneGain = gain(0, master);
    droneFilter = filter('lowpass', 650, 0.5);
    droneFilter.connect(droneGain);
    for (const [f, d] of [[55, 0], [82.4, 4], [110, -3], [164.8, 6]]) {
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = d;
      o.connect(gain(0.25, droneFilter));
      o.start();
    }
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.07;
    lfo.connect(gain(250, droneFilter.frequency));
    lfo.start();

    clackBus = gain(0.55, master);
  };

  A.setMuted = function (muted) {
    A.enabled = !muted;
    try { localStorage.setItem(PREF, muted ? '0' : '1'); } catch (e) { /* storage unavailable */ }
    if (!A.started) return;
    master.gain.setTargetAtTime(muted ? 0 : 0.9, ac.currentTime, 0.15);
  };

  function clack(t, k) {
    const src = ac.createBufferSource();
    src.buffer = whiteBuf;
    const bp = filter('bandpass', 1700 + Math.random() * 500, 1.4);
    const g = gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * k, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(bp);
    bp.connect(g);
    g.connect(clackBus);
    src.start(t, Math.random() * 2, 0.09);
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const og = gain(0.0001);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.3 * k, t + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(og);
    og.connect(clackBus);
    o.start(t);
    o.stop(t + 0.15);
  }

  // Called every frame by the map: vel in km per real second, night 0..1, biome name, px travelled this frame.
  A.update = function ({ vel, night, biome, px }) {
    if (!A.started || !A.enabled || ac.state !== 'running') return;
    const now = ac.currentTime;
    // Rail joints: clack-clack each time the train passes one.
    pxAcc += px;
    if (pxAcc >= 11) {
      pxAcc %= 11;
      if (now - lastClack > 0.24) {
        const k = biome === 'tunnel' ? 0.6 : 1;
        clack(now + 0.01, k);
        clack(now + 0.13, k * 0.75);
        lastClack = now;
      }
    }
    if (now - lastUpdate < 0.12) return;
    lastUpdate = now;
    gust = clamp(gust + (Math.random() - 0.5) * 0.22, 0.1, 1);
    const base = { steppe: 0.34, mountain: 0.24, glacier: 0.24, sea: 0.2, city: 0.14, tunnel: 0.02 }[biome] ?? 0.15;
    windGain.gain.setTargetAtTime(base * (0.45 + gust * 0.8) * (1 + 0.35 * night), now, 0.7);
    windFilter.frequency.setTargetAtTime(280 + gust * 800, now, 0.9);
    howlGain.gain.setTargetAtTime(base * 0.35 * Math.max(0, gust - 0.45), now, 1.2);
    howlFilter.frequency.setTargetAtTime(240 + gust * 260, now, 1.5);
    const move = clamp(vel / 12, 0, 1.5);
    rumbleGain.gain.setTargetAtTime((biome === 'tunnel' ? 0.5 : 0.28) * move, now, 0.25);
    rumbleFilter.frequency.setTargetAtTime(110 + move * 50, now, 0.4);
    droneGain.gain.setTargetAtTime(0.018 + 0.06 * night, now, 1.2);
  };

  // Bells: 'event', 'crisis', 'day' (new day), 'win', 'lose'.
  A.chime = function (kind) {
    if (!A.started || !A.enabled) return;
    const t = ac.currentTime + 0.02;
    const notes = {
      event: [[659.3, 0], [987.8, 0.16]],
      crisis: [[220, 0], [311.1, 0.02], [207.7, 0.35]],
      day: [[392, 0]],
      win: [[523.3, 0], [659.3, 0.18], [784, 0.36], [1046.5, 0.6]],
      lose: [[196, 0], [185, 0.4], [146.8, 0.8]],
    }[kind] || [[440, 0]];
    const vol = kind === 'day' ? 0.05 : 0.11;
    for (const [f, dt] of notes) {
      for (const [mult, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
        const o = ac.createOscillator();
        o.frequency.value = f * mult;
        const g = gain(0.0001, master);
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.exponentialRampToValueAtTime(vol * amp, t + dt + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + (kind === 'day' ? 1.2 : 2.2));
        o.connect(g);
        o.start(t + dt);
        o.stop(t + dt + 2.4);
      }
    }
  };
})();
