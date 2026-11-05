/* FROSTLINE — top-down world map: terrain generation, track, animated train, camera. */
(function () {
  const FL = globalThis.FL;
  const WW = 3200;
  const WH = 2200;
  const TOTAL = FL.ROUTE_TOTAL;
  // One biome per route segment, in route order.
  const BIOME = ['ash', 'mountain', 'sea', 'city', 'tunnel', 'glacier', 'steppe', 'terminus'];
  const M = (FL.Map = {});
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < 4; i++) {
      v += amp * vnoise(x * f, y * f);
      f *= 2;
      amp *= 0.5;
    }
    return v / 0.9375;
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgb = (c, a) => (a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // ---------- track ----------
  let PX, PY, CUM, N = 0, L = 1;
  const SEG_START = [];
  {
    let acc = 0;
    for (const g of FL.ROUTE) {
      SEG_START.push(acc);
      acc += g.len;
    }
  }

  function cr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  }

  function buildTrack() {
    const r = mulberry(91);
    const n = 14, cx = WW / 2, cy = WH / 2, ctrl = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.2;
      const rx = 1300 * (0.8 + r() * 0.28), ry = 820 * (0.78 + r() * 0.3);
      ctrl.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    const raw = [];
    for (let i = 0; i < n; i++) {
      const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
      for (let k = 0; k < 80; k++) raw.push(cr(p0, p1, p2, p3, k / 80));
    }
    const cum0 = [0];
    for (let j = 1; j < raw.length; j++) cum0.push(cum0[j - 1] + Math.hypot(raw[j][0] - raw[j - 1][0], raw[j][1] - raw[j - 1][1]));
    const L0 = cum0[cum0.length - 1] + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);
    // Switchbacks through the mountains, gentler wander elsewhere.
    const wig = [4, 34, 6, 12, 0, 30, 5, 3];
    const out = raw.map((p, j) => {
      const km = (cum0[j] / L0) * TOTAL;
      const si = FL.segIndexAt(km);
      const local = (km - SEG_START[si]) / FL.ROUTE[si].len;
      const amp = wig[si] * Math.sin(Math.PI * local);
      if (!amp) return p;
      const a = raw[(j + 1) % raw.length], b = raw[(j - 1 + raw.length) % raw.length];
      const tx = a[0] - b[0], ty = a[1] - b[1], tl = Math.hypot(tx, ty) || 1;
      const off = amp * Math.sin(cum0[j] / (si === 1 || si === 5 ? 55 : 120));
      return [p[0] + (-ty / tl) * off, p[1] + (tx / tl) * off];
    });
    N = out.length;
    PX = new Float32Array(N + 1);
    PY = new Float32Array(N + 1);
    CUM = new Float32Array(N + 1);
    for (let j = 0; j <= N; j++) {
      const p = out[j % N];
      PX[j] = p[0];
      PY[j] = p[1];
      if (j > 0) CUM[j] = CUM[j - 1] + Math.hypot(PX[j] - PX[j - 1], PY[j] - PY[j - 1]);
    }
    L = CUM[N];
  }

  function posAtS(s) {
    s = ((s % L) + L) % L;
    let lo = 0, hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (CUM[m] <= s) lo = m;
      else hi = m;
    }
    const seg = CUM[lo + 1] - CUM[lo] || 1;
    const t = (s - CUM[lo]) / seg;
    return { x: PX[lo] + (PX[lo + 1] - PX[lo]) * t, y: PY[lo] + (PY[lo + 1] - PY[lo]) * t, a: Math.atan2(PY[lo + 1] - PY[lo], PX[lo + 1] - PX[lo]) };
  }
  const posAt = (km) => posAtS((km / TOTAL) * L);
  const kmPerPx = () => TOTAL / L;
  const wrapKm = (km) => ((km % TOTAL) + TOTAL) % TOTAL;
  const biomeOfKm = (km) => BIOME[FL.segIndexAt(wrapKm(km))];
  M.posAt = posAt;

  // ---------- biome grid ----------
  const CELL = 10, GW = Math.ceil(WW / CELL), GH = Math.ceil(WH / CELL);
  let gridSeg, gridDist;
  function buildGrid() {
    gridSeg = new Uint8Array(GW * GH);
    gridDist = new Float32Array(GW * GH);
    const sx = [], sy = [], ss = [];
    for (let j = 0; j < N; j += 3) {
      sx.push(PX[j]);
      sy.push(PY[j]);
      ss.push(FL.segIndexAt((CUM[j] / L) * TOTAL));
    }
    const K = sx.length;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
        let best = 1e18, bi = 0;
        for (let k = 0; k < K; k++) {
          const dx = sx[k] - x, dy = sy[k] - y, d = dx * dx + dy * dy;
          if (d < best) {
            best = d;
            bi = k;
          }
        }
        const dist = Math.sqrt(best);
        // Warp region borders away from the line so they look natural, not polygonal.
        const w = Math.min(1, dist / 260) * 520;
        const wx = x + (fbm(x * 0.0022, y * 0.0022) - 0.5) * w;
        const wy = y + (fbm(x * 0.0022 + 31.7, y * 0.0022 + 17.3) - 0.5) * w;
        let wb = 1e18, wi = bi;
        if (w > 1) {
          for (let k = 0; k < K; k++) {
            const dx = sx[k] - wx, dy = sy[k] - wy, d = dx * dx + dy * dy;
            if (d < wb) {
              wb = d;
              wi = k;
            }
          }
        }
        gridSeg[gy * GW + gx] = ss[wi];
        gridDist[gy * GW + gx] = dist;
      }
    }
  }
  const cellIdx = (x, y) => clamp(Math.floor(y / CELL), 0, GH - 1) * GW + clamp(Math.floor(x / CELL), 0, GW - 1);
  const biomeAt = (x, y) => BIOME[gridSeg[cellIdx(x, y)]];
  const distAt = (x, y) => gridDist[cellIdx(x, y)];

  const PAL = {
    ash: [hex('#d9dce0'), hex('#aaa59d')],
    mountain: [hex('#c7cdd7'), hex('#8e96a6')],
    sea: [hex('#c4dbea'), hex('#86aac4')],
    city: [hex('#ced3da'), hex('#a7aeb9')],
    tunnel: [hex('#8d929c'), hex('#5d626c')],
    glacier: [hex('#e3f2f8'), hex('#a3cfe3')],
    steppe: [hex('#f3f6f9'), hex('#dbe2ea')],
    terminus: [hex('#dadee3'), hex('#b4bbc5')],
  };

  function baseColor(b, x, y) {
    const n = fbm(x * 0.0045, y * 0.0045);
    const n2 = fbm(x * 0.02 + 50, y * 0.02 + 20);
    const [a, c] = PAL[b];
    let t;
    if (b === 'ash') t = sstep(0.5, 0.75, n) * 0.9;
    else if (b === 'sea') t = sstep(0.3, 0.72, n);
    else if (b === 'steppe' || b === 'city' || b === 'terminus') t = n2 * 0.6;
    else t = n;
    const col = mix(a, c, t);
    const g = (n2 - 0.5) * 16;
    return [col[0] + g, col[1] + g, col[2] + g];
  }

  // ---------- decoration painters ----------
  function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
  const LIGHT = -2.35; // light from the north-west
  function peak(ctx, x, y, rad, r, tone) {
    const n = 6 + Math.floor(r() * 4), pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5;
      const rr = rad * (0.6 + r() * 0.5);
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.9]);
    }
    ctx.fillStyle = 'rgba(30,42,64,0.2)';
    poly(ctx, pts.map((p) => [p[0] + rad * 0.35, p[1] + rad * 0.3]));
    ctx.fill();
    const dark = tone === 'ice' ? hex('#6e9fbd') : hex('#5c6577');
    const lite = tone === 'ice' ? hex('#e8f6fc') : hex('#bfc7d4');
    const draw = (scale, d, l) => {
      const ps = pts.map((p) => [x + (p[0] - x) * scale, y + (p[1] - y) * scale]);
      for (let i = 0; i < n; i++) {
        const p1 = ps[i], p2 = ps[(i + 1) % n];
        const am = Math.atan2((p1[1] + p2[1]) / 2 - y, (p1[0] + p2[0]) / 2 - x);
        const sh = 0.5 + 0.5 * Math.cos(am - LIGHT);
        ctx.fillStyle = rgb(mix(d, l, sh));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        ctx.fill();
      }
    };
    draw(1, dark, lite);
    if (rad > 18) draw(0.45, hex('#c8d4e4'), hex('#ffffff'));
  }
  function deadTree(ctx, x, y, r) {
    ctx.strokeStyle = 'rgba(30,40,60,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6, y + 5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(78,68,62,0.6)';
    ctx.lineWidth = 1;
    const k = 3 + Math.floor(r() * 3);
    for (let i = 0; i < k; i++) {
      const a = r() * Math.PI * 2, l = 2 + r() * 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  function rock(ctx, x, y, s, r) {
    ctx.fillStyle = 'rgba(30,40,60,0.2)';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.5, s, s * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = r() < 0.5 ? '#8d8a87' : '#9b9893';
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 0.75, r() * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(x - s * 0.25, y - s * 0.25, s * 0.5, s * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function crack(ctx, x, y, r, color, w, steps, len) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    let a = r() * Math.PI * 2;
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 1.1;
      x += Math.cos(a) * len * (0.5 + r());
      y += Math.sin(a) * len * (0.5 + r());
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  function building(ctx, x, y, w, h, ang, tall, lit, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const sh = tall ? 12 : 4;
    ctx.fillStyle = 'rgba(28,38,58,0.25)';
    ctx.fillRect(-w / 2 + sh * 0.7, -h / 2 + sh * 0.6, w, h);
    ctx.fillStyle = tall ? '#5f6775' : '#767e8c';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(240,244,249,0.85)';
    ctx.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h * (0.3 + r() * 0.5));
    if (lit) {
      ctx.fillStyle = '#ffb84d';
      for (let i = 0; i < 3; i++) ctx.fillRect(-w / 2 + 2 + r() * (w - 4), h / 2 - 3, 1.6, 1.6);
    }
    ctx.restore();
  }
  function ship(ctx, x, y, ang, len) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(30,45,70,0.25)';
    poly(ctx, [[-len / 2 + 4, 4], [len / 2 - 6, 4], [len / 2 + 4, 9], [len / 2 - 6, 14], [-len / 2 + 4, 14]]);
    ctx.fill();
    ctx.fillStyle = '#4b505b';
    poly(ctx, [[-len / 2, -5], [len / 2 - 10, -5], [len / 2, 0], [len / 2 - 10, 5], [-len / 2, 5]]);
    ctx.fill();
    ctx.fillStyle = '#e9eef4';
    ctx.fillRect(-len / 2 + 4, -3, len * 0.35, 6);
    ctx.fillStyle = '#8c6b4f';
    ctx.fillRect(len * 0.05, -2, len * 0.15, 4);
    ctx.restore();
  }

  // ---------- world painting ----------
  let world = null, mini = null, ready = false;
  const DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';

  function paintWorld() {
    world = document.createElement('canvas');
    world.width = WW;
    world.height = WH;
    const ctx = world.getContext('2d');

    // Terrain base, painted per cell then upscaled smoothly.
    const small = document.createElement('canvas');
    small.width = GW;
    small.height = GH;
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(GW, GH);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
        const c = baseColor(BIOME[gridSeg[gy * GW + gx]], x, y);
        const i = (gy * GW + gx) * 4;
        img.data[i] = c[0];
        img.data[i + 1] = c[1];
        img.data[i + 2] = c[2];
        img.data[i + 3] = 255;
      }
    }
    sctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, WW, WH);

    const r = mulberry(7);
    // Fine grain: sparkle and grit.
    for (let i = 0; i < 26000; i++) {
      const x = r() * WW, y = r() * WH;
      ctx.fillStyle = r() < 0.6 ? 'rgba(255,255,255,0.55)' : 'rgba(70,80,100,0.12)';
      ctx.fillRect(x, y, 1.4, 1.4);
    }

    const peaks = [];
    for (let i = 0; i < 11000; i++) {
      const x = r() * WW, y = r() * WH;
      const b = biomeAt(x, y), d = distAt(x, y);
      if (b === 'tunnel') {
        if (d > 12 && r() < 0.45) peaks.push([x, y, 16 + r() * 30, 'rock']);
        continue;
      }
      if (d < 26) continue;
      switch (b) {
        case 'ash':
          if (r() < 0.09) deadTree(ctx, x, y, r);
          else if (r() < 0.08) rock(ctx, x, y, 2 + r() * 4, r);
          break;
        case 'mountain':
          if (d > 36 && r() < 0.55) peaks.push([x, y, 20 + r() * Math.min(60, d * 0.22), 'rock']);
          break;
        case 'sea':
          if (r() < 0.32) crack(ctx, x, y, r, 'rgba(70,110,145,0.45)', 1, 5, 9);
          else if (r() < 0.12) crack(ctx, x, y, r, 'rgba(255,255,255,0.9)', 2.2, 2, 7);
          break;
        case 'glacier':
          if (r() < 0.35) crack(ctx, x, y, r, 'rgba(60,120,160,0.6)', 1.6, 3, 12);
          else if (d > 50 && r() < 0.18) peaks.push([x, y, 10 + r() * 24, 'ice']);
          break;
        case 'steppe':
          if (r() < 0.55) {
            const l = 20 + r() * 50;
            ctx.strokeStyle = 'rgba(255,255,255,0.9)';
            ctx.lineWidth = 1 + r() * 1.5;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(0.32) * l, y + Math.sin(0.32) * l);
            ctx.stroke();
          } else if (r() < 0.04) rock(ctx, x, y, 2 + r() * 3, r);
          break;
        case 'city':
        case 'terminus':
          if (r() < 0.04) deadTree(ctx, x, y, r);
          break;
      }
    }
    peaks.sort((a, b) => a[1] - b[1]);
    for (const p of peaks) peak(ctx, p[0], p[1], p[2], r, p[3]);

    // Drowned city blocks.
    for (let c = 0; c < 400; c++) {
      const cx = r() * WW, cy = r() * WH;
      if (biomeAt(cx, cy) !== 'city' || distAt(cx, cy) < 40) continue;
      const ang = r() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
      const k = 6 + Math.floor(r() * 16);
      for (let i = 0; i < k; i++) {
        const gx = (Math.floor(r() * 6) - 3) * 18, gy = (Math.floor(r() * 6) - 3) * 18;
        const x = cx + gx * ca - gy * sa, y = cy + gx * sa + gy * ca;
        if (distAt(x, y) < 24 || biomeAt(x, y) !== 'city') continue;
        building(ctx, x, y, 8 + r() * 8, 8 + r() * 8, ang, r() < 0.2, false, r);
      }
    }
    // Frozen ships in the sea.
    for (let c = 0, placed = 0; c < 2000 && placed < 9; c++) {
      const x = r() * WW, y = r() * WH;
      if (biomeAt(x, y) !== 'sea' || distAt(x, y) < 60) continue;
      ship(ctx, x, y, r() * Math.PI, 30 + r() * 30);
      placed++;
    }

    paintTrack(ctx);
    paintStations(ctx, r);
    paintLabels(ctx);

    mini = document.createElement('canvas');
    mini.width = 320;
    mini.height = 220;
    const mctx = mini.getContext('2d');
    mctx.imageSmoothingQuality = 'high';
    mctx.drawImage(world, 0, 0, mini.width, mini.height);
    ready = true;
  }

  function forTrack(step, fn) {
    for (let s = 0; s < L; s += step) fn(posAtS(s), s);
  }

  function paintTrack(ctx) {
    const kmAt = (s) => (s / L) * TOTAL;
    // Bed and trestles.
    forTrack(3, (p, s) => {
      const b = biomeOfKm(kmAt(s));
      if (b === 'tunnel') return;
      ctx.fillStyle = b === 'sea' || b === 'city' ? 'rgba(70,78,94,0.9)' : 'rgba(110,108,112,0.45)';
      const w = b === 'sea' || b === 'city' ? 7 : 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, w, 0, Math.PI * 2);
      ctx.fill();
    });
    // Trestle bracing.
    forTrack(14, (p, s) => {
      const b = biomeOfKm(kmAt(s));
      if (b !== 'sea' && b !== 'city') return;
      const nx = -Math.sin(p.a), ny = Math.cos(p.a);
      ctx.strokeStyle = 'rgba(30,38,52,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + nx * 11, p.y + ny * 11);
      ctx.lineTo(p.x - nx * 11, p.y - ny * 11);
      ctx.stroke();
    });
    // Ties.
    forTrack(5, (p, s) => {
      const b = biomeOfKm(kmAt(s));
      if (b === 'tunnel') return;
      const nx = -Math.sin(p.a) * 4.5, ny = Math.cos(p.a) * 4.5;
      ctx.strokeStyle = '#5b4b40';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x + nx, p.y + ny);
      ctx.lineTo(p.x - nx, p.y - ny);
      ctx.stroke();
    });
    // Rails, split into runs by whether they are underground.
    for (const side of [-2.4, 2.4]) {
      let underground = null;
      ctx.lineCap = 'round';
      let started = false;
      const flush = () => {
        if (!started) return;
        if (underground) {
          ctx.setLineDash([8, 7]);
          ctx.strokeStyle = 'rgba(25,28,38,0.55)';
          ctx.lineWidth = 1.6;
        } else {
          ctx.setLineDash([]);
          ctx.strokeStyle = '#2f3440';
          ctx.lineWidth = 1.3;
        }
        ctx.stroke();
        started = false;
      };
      forTrack(4, (p, s) => {
        const u = biomeOfKm(kmAt(s)) === 'tunnel';
        const x = p.x - Math.sin(p.a) * side, y = p.y + Math.cos(p.a) * side;
        if (u !== underground) {
          flush();
          underground = u;
        }
        if (!started) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      });
      flush();
      ctx.setLineDash([]);
    }
    // Tunnel portals.
    const ti = BIOME.indexOf('tunnel');
    for (const km of [SEG_START[ti], SEG_START[ti] + FL.ROUTE[ti].len]) {
      const p = posAt(km);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = '#23262e';
      ctx.fillRect(-4, -11, 8, 22);
      ctx.fillStyle = '#0f1116';
      ctx.fillRect(-2, -6, 4, 12);
      ctx.restore();
    }
  }

  function paintStations(ctx, r) {
    for (let i = 0; i < FL.ROUTE.length; i++) {
      const p = posAt(SEG_START[i]);
      const toC = Math.atan2(p.y - WH / 2, p.x - WW / 2);
      const nx = Math.cos(toC), ny = Math.sin(toC);
      if (i === 0) {
        // Halvard Terminus: yards, roundhouse and lights.
        for (let k = 0; k < 26; k++) {
          const along = (r() - 0.5) * 160, out = 22 + r() * 70;
          const x = p.x + Math.cos(p.a) * along + nx * out, y = p.y + Math.sin(p.a) * along + ny * out;
          building(ctx, x, y, 10 + r() * 14, 8 + r() * 10, p.a, r() < 0.25, true, r);
          lights.push({ x, y, r: 26 + r() * 16, c: '#ffb84d' });
        }
        ctx.fillStyle = '#6b707c';
        ctx.beginPath();
        ctx.arc(p.x - nx * 46, p.y - ny * 46, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#eef2f6';
        ctx.beginPath();
        ctx.arc(p.x - nx * 46, p.y - ny * 46, 8, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const x = p.x + nx * 16, y = p.y + ny * 16;
      building(ctx, x, y, 22, 9, p.a, false, false, r);
      lights.push({ x: p.x + nx * 10, y: p.y + ny * 10, r: 34, c: '#ffc46b' });
      ctx.fillStyle = 'rgba(60,64,74,0.8)';
      ctx.save();
      ctx.translate(p.x + nx * 8.5, p.y + ny * 8.5);
      ctx.rotate(p.a);
      ctx.fillRect(-14, -1, 28, 2);
      ctx.restore();
    }
  }

  function label(ctx, text, x, y, size, alpha) {
    ctx.font = `800 ${size}px ${DISPLAY}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(size * 0.18)}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = `rgba(245,248,252,${alpha * 0.9})`;
    ctx.lineWidth = size * 0.28;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = `rgba(32,44,66,${alpha})`;
    ctx.fillText(text, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  function paintLabels(ctx) {
    FL.ROUTE.forEach((g, i) => {
      const p = posAt(SEG_START[i] + g.len / 2);
      const toC = Math.atan2(p.y - WH / 2, p.x - WW / 2);
      const off = i === 4 ? 90 : 150;
      const name = g.name.replace(/^The /, '').toUpperCase();
      label(ctx, name, p.x + Math.cos(toC) * off, p.y + Math.sin(toC) * off, 30, 0.62);
    });
    const p = posAt(0);
    const toC = Math.atan2(p.y - WH / 2, p.x - WW / 2);
    label(ctx, 'HALVARD TERMINUS', p.x + Math.cos(toC) * 120, p.y + Math.sin(toC) * 120, 26, 0.8);
  }

  // ---------- runtime ----------
  let cv, ctx, mm, mctx, getState, onCarClick;
  let dpr = 1, cw = 0, ch = 0, minZ = 0.3;
  const cam = { x: WW / 2, y: WH / 2, z: 1.2, follow: true, snapped: false };
  let head = null, lastT = 0, plan = 0;
  const clock = { t: 0.3, rate: 1, ff: false };
  const hooks = {};
  const lights = [];
  function glow(c, x, y, r, color, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const [cr2, cg, cb] = hex(color);
    g.addColorStop(0, `rgba(${cr2},${cg},${cb},${a})`);
    g.addColorStop(1, `rgba(${cr2},${cg},${cb},0)`);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  const smoke = [], floats = [], flakes = [];
  let carHits = [];
  let hoverId = null;
  M.selectedId = null;

  const CAR_COLORS = {
    engine: '#39445a', first: '#c9a14a', greenhouse: '#5aa267', second: '#4f9c86', water: '#3f7fa6', infirmary: '#dfe5ec',
    workshop: '#7d6a55', armory: '#5a4b60', third: '#5d7ea6', vats: '#6d7a4c', tail: '#8a6646',
  };
  const HEAT_GLOW = ['#7aa6e0', '#f2c46b', '#ffdf96'];
  M.CAR_COLORS = CAR_COLORS;

  function resize() {
    const rect = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = rect.width;
    ch = rect.height;
    cv.width = Math.max(1, Math.round(cw * dpr));
    cv.height = Math.max(1, Math.round(ch * dpr));
    minZ = Math.max(cw / WW, ch / WH);
    if (!cam.sized) {
      cam.z = clamp(Math.min(cw, ch) / 520, 0.85, 1.6);
      cam.sized = true;
    }
    cam.z = clamp(cam.z, minZ, 3);
    const n = Math.round((cw * ch) / 5000);
    flakes.length = 0;
    for (let i = 0; i < n; i++) flakes.push({ x: Math.random() * cw, y: Math.random() * ch, r: Math.random() * 1.7 + 0.4, v: Math.random() * 0.6 + 0.4 });
    if (mm) {
      const mr = mm.getBoundingClientRect();
      mm.width = Math.max(1, Math.round(mr.width * dpr));
      mm.height = Math.max(1, Math.round(mr.height * dpr));
    }
  }

  function trainLayout(s, headKm) {
    const kpp = kmPerPx();
    const out = [];
    let d = headKm;
    for (const car of s.cars) {
      const len = car.type === 'engine' ? 30 : 23;
      const front = posAt(d), rear = posAt(d - len * kpp), mid = posAt(d - (len / 2) * kpp);
      out.push({ car, len, x: mid.x, y: mid.y, a: Math.atan2(front.y - rear.y, front.x - rear.x), km: d - (len / 2) * kpp });
      d -= (len + 4) * kpp;
    }
    return out;
  }
  const trainLenKm = (s) => s.cars.reduce((a, c) => a + (c.type === 'engine' ? 34 : 27), 0) * kmPerPx();

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r);
    else c.rect(x, y, w, h);
  }

  function drawCar(c, it, s, now) {
    const { car, len } = it;
    const t = FL.CAR_TYPES[car.type];
    const w = 9.5;
    const under = biomeOfKm(it.km) === 'tunnel';
    c.save();
    c.translate(it.x, it.y);
    c.rotate(it.a);
    if (under) c.globalAlpha = 0.35;
    if (!under) {
      c.fillStyle = 'rgba(20,30,50,0.3)';
      rr(c, -len / 2 + 3, -w / 2 + 3, len, w, 2.5);
      c.fill();
    }
    const col = CAR_COLORS[car.type] || '#666';
    c.fillStyle = col;
    if (car.type === 'engine') {
      c.beginPath();
      c.moveTo(-len / 2, -w / 2);
      c.lineTo(len / 2 - 7, -w / 2);
      c.quadraticCurveTo(len / 2 + 1, 0, len / 2 - 7, w / 2);
      c.lineTo(-len / 2, w / 2);
      c.closePath();
      c.fill();
      c.fillStyle = '#596682';
      c.fillRect(-len / 2 + 3, -w / 2 + 2, len * 0.45, w - 4);
      c.fillStyle = '#ffe7a6';
      c.beginPath();
      c.arc(len / 2 - 3, 0, 1.8, 0, Math.PI * 2);
      c.fill();
    } else {
      rr(c, -len / 2, -w / 2, len, w, 2.2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 0.6;
      c.stroke();
      // Roof detail by type.
      if (car.type === 'greenhouse') {
        c.fillStyle = 'rgba(190,255,190,0.55)';
        for (let i = 0; i < 5; i++) c.fillRect(-len / 2 + 2 + i * 4, -w / 2 + 1.5, 3, w - 3);
      } else if (car.type === 'water' || car.type === 'vats') {
        c.fillStyle = car.type === 'water' ? '#8cc6e8' : '#a3ad7c';
        for (const ox of [-5, 5]) {
          c.beginPath();
          c.arc(ox, 0, 3.2, 0, Math.PI * 2);
          c.fill();
        }
      } else if (car.type === 'infirmary') {
        c.fillStyle = '#3c8fb0';
        c.fillRect(-len / 2 + 2, -1, len - 4, 2);
      } else if (car.type === 'workshop') {
        c.strokeStyle = 'rgba(255,220,160,0.5)';
        c.lineWidth = 0.8;
        for (let i = -3; i <= 3; i++) {
          c.beginPath();
          c.moveTo(i * 3 - 2, -w / 2 + 1);
          c.lineTo(i * 3 + 2, w / 2 - 1);
          c.stroke();
        }
      } else {
        c.fillStyle = 'rgba(255,255,255,0.32)';
        rr(c, -len / 2 + 2, -w / 2 + 1.6, len - 4, w - 3.2, 1.5);
        c.fill();
      }
      if (t.cls) {
        const heat = s.classes[t.cls].heat;
        c.fillStyle = HEAT_GLOW[heat];
        for (let i = 0; i < 4; i++) {
          const x = -len / 2 + 3 + i * ((len - 6) / 3.5);
          c.fillRect(x, -w / 2 - 0.2, 2.4, 1.3);
          c.fillRect(x, w / 2 - 1.1, 2.4, 1.3);
        }
      }
    }
    if (car.cond <= 0 || car.cond < 30) {
      const flick = car.cond <= 0 ? 0.35 + 0.3 * Math.sin(now / 120) : 0.18;
      c.fillStyle = `rgba(255,70,60,${flick})`;
      rr(c, -len / 2, -w / 2, len, w, 2.2);
      c.fill();
    }
    if (M.selectedId === car.id || hoverId === car.id) {
      c.globalAlpha = 1;
      c.strokeStyle = M.selectedId === car.id ? '#ffb454' : 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.6;
      rr(c, -len / 2 - 2, -w / 2 - 2, len + 4, w + 4, 3.5);
      c.stroke();
    }
    c.restore();
  }

  function drawHeadlight(c, it, k) {
    c.save();
    c.translate(it.x, it.y);
    c.rotate(it.a);
    c.globalCompositeOperation = 'lighter';
    const g = c.createLinearGradient(it.len / 2, 0, it.len / 2 + 90, 0);
    g.addColorStop(0, `rgba(255,214,140,${0.45 * (k == null ? 1 : k)})`);
    g.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(it.len / 2, -3);
    c.lineTo(it.len / 2 + 90, -30);
    c.lineTo(it.len / 2 + 90, 30);
    c.lineTo(it.len / 2, 3);
    c.closePath();
    c.fill();
    c.restore();
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
    lastT = now;
    requestAnimationFrame(frame);
    const s = getState();
    if (!s) return;
    if (head == null) head = s.distance;
    const prevHead = head;
    // The clock: each day lasts DAY_SEC at 1x. The train rolls toward the
    // distance it will have covered by midnight, then the day is simulated.
    if (ready && hooks.canRun && hooks.canRun()) {
      const rate = clock.rate * (clock.ff ? 10 : 1);
      const remaining = Math.max(1e-6, 1 - clock.t);
      const step = Math.min((dt * rate) / M.DAY_SEC, remaining);
      if (plan > head) head += (plan - head) * (step / remaining);
      clock.t += step;
      if (clock.t >= 1 - 1e-6) {
        clock.t = 0;
        clock.ff = false;
        if (hooks.onMidnight) hooks.onMidnight();
      }
    }
    if (hooks.onTick) hooks.onTick(clock.t);
    const kmMoved = Math.max(0, head - prevHead);
    const vel = dt > 0 ? kmMoved / dt : 0; // km per real second
    const moving = vel > 0.4;
    const u = Math.min(clock.t, 1 - clock.t); // distance from midnight
    const night = 1 - sstep(0.05, 0.15, u);
    const twilight = Math.exp(-Math.pow((u - 0.165) / 0.05, 2));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#c9d2dd';
    ctx.fillRect(0, 0, cw, ch);
    if (!ready) return;

    const layout = trainLayout(s, head);
    // Camera
    const mid = posAt(head - trainLenKm(s) * 0.35);
    if (cam.follow) {
      const k = cam.snapped ? 1 - Math.exp(-dt * 5) : 1;
      cam.x += (mid.x - cam.x) * k;
      cam.y += (mid.y - cam.y) * k;
      cam.snapped = true;
    }
    const vw = cw / cam.z, vh = ch / cam.z;
    cam.x = vw >= WW ? WW / 2 : clamp(cam.x, vw / 2, WW - vw / 2);
    cam.y = vh >= WH ? WH / 2 : clamp(cam.y, vh / 2, WH - vh / 2);
    const sx = cam.x - vw / 2, sy = cam.y - vh / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(world, sx, sy, vw, vh, 0, 0, cw, ch);
    const z = cam.z * dpr;
    ctx.setTransform(z, 0, 0, z, -sx * z, -sy * z);

    // Next station marker.
    const nextIdx = FL.ROUTE.findIndex((g, i) => SEG_START[i] > s.distance);
    const nextKm = nextIdx === -1 ? TOTAL : SEG_START[nextIdx];
    const np = posAt(nextKm);
    const pulse = (now / 1000) % 1.6 / 1.6;
    ctx.strokeStyle = `rgba(255,180,84,${0.9 * (1 - pulse)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(np.x, np.y, 8 + pulse * 26, 0, Math.PI * 2);
    ctx.stroke();

    // Smoke
    const eng = layout[0];
    if (eng && biomeOfKm(eng.km) !== 'tunnel' && !s.over) {
      const rate = moving ? 3 : 0.25;
      if (Math.random() < rate * dt * 20) {
        smoke.push({ x: eng.x - Math.cos(eng.a) * 4, y: eng.y - Math.sin(eng.a) * 4, vx: -Math.cos(eng.a) * (moving ? 18 : 2) - 6, vy: -Math.sin(eng.a) * (moving ? 18 : 2) - 4, age: 0, life: 2.4 + Math.random() });
      }
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.age += dt;
      if (p.age > p.life) {
        smoke.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.age / p.life;
      ctx.fillStyle = `rgba(236,239,245,${0.55 * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3 + k * 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Train
    carHits = [];
    for (let i = layout.length - 1; i >= 0; i--) {
      drawCar(ctx, layout[i], s, now);
      carHits.push({ id: layout[i].car.id, x: layout[i].x, y: layout[i].y });
    }
    // Night falls over the map; lamps and windows glow through it.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (night > 0.01) {
      ctx.fillStyle = `rgba(6,14,40,${0.72 * night})`;
      ctx.fillRect(0, 0, cw, ch);
    }
    if (twilight > 0.01) {
      ctx.fillStyle = `rgba(255,126,60,${0.14 * twilight})`;
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.setTransform(z, 0, 0, z, -sx * z, -sy * z);
    ctx.globalCompositeOperation = 'lighter';
    if (night > 0.02) {
      for (const l of lights) {
        if (l.x < sx - 40 || l.x > sx + vw + 40 || l.y < sy - 40 || l.y > sy + vh + 40) continue;
        glow(ctx, l.x, l.y, l.r, l.c, 0.55 * night);
      }
      for (const it of layout) {
        const t = FL.CAR_TYPES[it.car.type];
        const c = t.cls ? HEAT_GLOW[s.classes[t.cls].heat] : it.car.type === 'greenhouse' ? '#9cf29a' : it.car.type === 'engine' ? null : '#cfe6ff';
        if (c && it.car.cond > 0) glow(ctx, it.x, it.y, 18, c, (t.cls ? 0.5 : 0.3) * night);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (eng && biomeOfKm(eng.km) !== 'tunnel') drawHeadlight(ctx, eng, 0.45 + 0.75 * night);

    // Screen space overlays
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const biome = biomeOfKm(head);
    const density = { steppe: 1, mountain: 0.6, glacier: 0.6, tunnel: 0.08 }[biome] ?? 0.4;
    const wind = moving ? 1 + Math.min(4, vel / 4) : 0.6;
    if (FL.Audio) FL.Audio.update({ vel, night, biome, px: kmMoved / kmPerPx() });
    ctx.fillStyle = `rgba(255,255,255,${0.85 - 0.4 * night})`;
    const count = Math.floor(flakes.length * density);
    for (let i = 0; i < count; i++) {
      const f = flakes[i];
      f.y += f.v * (0.6 + wind * 0.25);
      f.x -= (0.3 + wind) * f.r * 0.6;
      if (f.y > ch) f.y = -2;
      if (f.x < -2) f.x = cw + 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (biome === 'steppe') {
      ctx.fillStyle = 'rgba(238,243,250,0.22)';
      ctx.fillRect(0, 0, cw, ch);
    } else if (biome === 'tunnel') {
      ctx.fillStyle = 'rgba(10,12,18,0.25)';
      ctx.fillRect(0, 0, cw, ch);
    }
    const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    vg.addColorStop(0, 'rgba(8,16,30,0)');
    vg.addColorStop(1, 'rgba(8,16,30,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cw, ch);

    // Floating numbers
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const k = (now - f.t0) / 2200;
      if (k >= 1) {
        floats.splice(i, 1);
        continue;
      }
      if (k < 0) continue;
      const sxp = (f.wx - sx) * cam.z, syp = (f.wy - sy) * cam.z - 30 - k * 46 - f.row * 21;
      ctx.globalAlpha = 1 - k * k;
      ctx.font = `700 18px ${DISPLAY}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10,18,32,0.85)';
      ctx.strokeText(f.text, sxp, syp);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sxp, syp);
      ctx.globalAlpha = 1;
    }

    drawMinimap(s, sx, sy, vw, vh);
  }

  function drawMinimap(s, sx, sy, vw, vh) {
    if (!mm || !mini || mm.width < 2) return;
    const w = mm.width, h = mm.height;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.drawImage(mini, 0, 0, w, h);
    const kx = w / WW, ky = h / WH;
    // Travelled path
    mctx.strokeStyle = '#ffb454';
    mctx.lineWidth = 2.2 * dpr;
    mctx.lineCap = 'round';
    mctx.beginPath();
    const endS = (s.distance / TOTAL) * L;
    for (let x = 0; x <= endS; x += 24) {
      const p = posAtS(Math.min(x, endS));
      if (x === 0) mctx.moveTo(p.x * kx, p.y * ky);
      else mctx.lineTo(p.x * kx, p.y * ky);
    }
    const pe = posAtS(endS);
    mctx.lineTo(pe.x * kx, pe.y * ky);
    mctx.stroke();
    mctx.strokeStyle = 'rgba(255,255,255,0.9)';
    mctx.lineWidth = 1 * dpr;
    mctx.strokeRect(sx * kx, sy * ky, vw * kx, vh * ky);
    const hp = posAt(head);
    mctx.fillStyle = '#ffb454';
    mctx.strokeStyle = '#14213a';
    mctx.lineWidth = 1.5 * dpr;
    mctx.beginPath();
    mctx.arc(hp.x * kx, hp.y * ky, 3.6 * dpr, 0, Math.PI * 2);
    mctx.fill();
    mctx.stroke();
  }

  // ---------- input ----------
  function screenToWorld(px, py) {
    const vw = cw / cam.z, vh = ch / cam.z;
    return { x: cam.x - vw / 2 + px / cam.z, y: cam.y - vh / 2 + py / cam.z };
  }
  function hitCar(px, py) {
    const w = screenToWorld(px, py);
    let best = null, bd = 16 / Math.min(1, cam.z);
    for (const h of carHits) {
      const d = Math.hypot(h.x - w.x, h.y - w.y);
      if (d < bd) {
        bd = d;
        best = h.id;
      }
    }
    return best;
  }
  function bindInput() {
    const pts = new Map();
    let moved = false, pinch0 = 0, z0 = 1;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      moved = false;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
        z0 = cam.z;
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) {
        hoverId = hitCar(e.offsetX, e.offsetY);
        cv.style.cursor = hoverId ? 'pointer' : 'grab';
        return;
      }
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
      if (pts.size === 2) {
        p.x = e.offsetX;
        p.y = e.offsetY;
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) cam.z = clamp(z0 * (d / pinch0), minZ, 3);
        moved = true;
        return;
      }
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (moved) {
        cam.follow = false;
        cam.x -= dx / cam.z;
        cam.y -= dy / cam.z;
        p.x = e.offsetX;
        p.y = e.offsetY;
        cv.style.cursor = 'grabbing';
        if (M.onFollowChange) M.onFollowChange(false);
      }
    });
    const end = (e) => {
      const had = pts.has(e.pointerId);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch0 = 0;
      if (had && !moved && e.type === 'pointerup') {
        const id = hitCar(e.offsetX, e.offsetY);
        if (id && onCarClick) onCarClick(id);
      }
      cv.style.cursor = 'grab';
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => (hoverId = null));
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        M.zoomBy(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false }
    );
    if (mm) {
      mm.addEventListener('click', (e) => {
        const r = mm.getBoundingClientRect();
        cam.x = ((e.clientX - r.left) / r.width) * WW;
        cam.y = ((e.clientY - r.top) / r.height) * WH;
        cam.follow = false;
        if (M.onFollowChange) M.onFollowChange(false);
      });
    }
    window.addEventListener('resize', resize);
  }

  // ---------- public API ----------
  M.init = function (opts) {
    cv = opts.canvas;
    ctx = cv.getContext('2d');
    mm = opts.minimap || null;
    mctx = mm ? mm.getContext('2d') : null;
    getState = opts.getState;
    onCarClick = opts.onCarClick;
    M.onFollowChange = opts.onFollowChange;
    hooks.canRun = opts.canRun;
    hooks.onMidnight = opts.onMidnight;
    hooks.onTick = opts.onTick;
    buildTrack();
    buildGrid();
    resize();
    bindInput();
    requestAnimationFrame(frame);
    const go = () => {
      if (!ready) paintWorld();
      if (opts.onReady) opts.onReady();
    };
    const fonts = document.fonts && document.fonts.load ? document.fonts.load(`800 30px ${DISPLAY}`) : Promise.resolve();
    Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]).then(go, go);
  };
  M.DAY_SEC = 8;
  M.clock = clock;
  // Where the train should be by midnight (km). The UI updates it whenever plans change.
  M.setPlan = (km) => {
    plan = km;
  };
  M.syncHead = function (km, t) {
    head = km;
    plan = km;
    if (t != null) clock.t = t;
    clock.ff = false;
    floats.length = 0;
    cam.follow = true;
    if (M.onFollowChange) M.onFollowChange(true);
  };
  M.fastForward = () => {
    clock.ff = true;
  };
  M.setRate = (r) => {
    clock.rate = r;
  };
  M.clearFloats = () => {
    floats.length = 0;
  };
  M.float = function (text, color, row, delay) {
    const s = getState();
    const e = posAt(head);
    floats.push({ text, color, wx: e.x, wy: e.y, row: row || 0, t0: performance.now() + (delay || 0) });
    return s;
  };
  M.follow = function () {
    cam.follow = true;
    if (M.onFollowChange) M.onFollowChange(true);
  };
  M.zoomBy = function (f) {
    cam.z = clamp(cam.z * f, minZ, 3);
  };
  M.resize = () => resize();
  M.isReady = () => ready;
  M.biomeAtKm = biomeOfKm;
})();
