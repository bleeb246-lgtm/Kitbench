(function () {
  'use strict';
  const G = window.TrayGeom, B = window.LightBar, $ = id => document.getElementById(id), KEY = 'lightbar-v1', REV = 2;
  const VIEW = { benchIn: 32, fx: 'white', color: '#ff5a1f', cct: 4000, bri: 80 };
  const NUM = ['wallIn', 'shelfIn', 'legLIn', 'legRIn', 'cleatTIn', 'cleatHIn', 'stripW', 'stripT', 'stripL', 'cutPitch', 'bendR', 'clr', 'lipH', 'floor', 'holeD', 'holePitch', 'maxLen', 'pegClr', 'clipGap', 'clipsPer', 'troughEndIn', 'wireD', 'ecW', 'ecT', 'ecL', 'capR', 'boxW', 'boxL', 'boxT', 'cct', 'bri'];
  const BOOL = ['left', 'right', 'autoLegs', 'trough', 'box'], TXT = ['fx', 'color'];
  const fresh = () => ({ ...B.DEFAULTS, ...VIEW });
  let P = fresh(), M = null, lay = null, list = [], tab = 'run', sel = 0;
  const cache = new Map();

  // Saved values that are just the old placeholder defaults give way to the measured ones.
  const OLD = { stripW: 12.6, stripT: 6.8, cleatTIn: 0, cleatHIn: 3.5, wireD: 5 };
  const merge = o => { if (o) for (const k of [...NUM, ...BOOL, ...TXT]) if (typeof o[k] === typeof P[k] && !(o.rev !== REV && OLD[k] === o[k])) P[k] = o[k]; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...P, rev: REV })); } catch (e) { /* private mode */ } };
  const inch = mm => (mm / 25.4).toFixed(1) + '"';

  // ---------------------------------------------------------------- parts
  function getPart(kind, arg) {
    const k = kind + JSON.stringify(arg) + JSON.stringify(Object.keys(B.DEFAULTS).map(n => P[n]));
    if (!cache.has(k)) { if (cache.size > 60) cache.clear(); cache.set(k, B.part(M, P, kind, arg)); }
    return cache.get(k);
  }

  // ---------------------------------------------------------------- 3D
  const T = window.THREE, stage = $('stage');
  const ren = new T.WebGLRenderer({ antialias: true });
  ren.setPixelRatio(Math.min(2, devicePixelRatio || 1)); ren.outputEncoding = T.sRGBEncoding; ren.toneMapping = T.ACESFilmicToneMapping;
  stage.prepend(ren.domElement);
  const cam = new T.PerspectiveCamera(38, 1, 5, 20000); cam.up.set(0, 0, 1);
  const ctl = new T.OrbitControls(cam, ren.domElement); ctl.addEventListener('change', () => { dirty = true; });
  const runScene = new T.Scene(), partScene = new T.Scene();
  runScene.background = new T.Color(0x14181D); partScene.background = new T.Color(0x20262E);
  const amb = new T.HemisphereLight(0xffffff, 0x8090a0, 0.35); runScene.add(amb);
  const work = new T.DirectionalLight(0xffffff, 0.3); work.position.set(-500, -1500, 900); runScene.add(work);
  partScene.add(new T.HemisphereLight(0xffffff, 0x445055, 0.8));
  const d2 = new T.DirectionalLight(0xffffff, 0.8); d2.position.set(-300, -500, 700); partScene.add(d2);
  const room = new T.Group(), parts = new T.Group(), glow = new T.Group(); runScene.add(room, parts, glow);
  const lamps = Array.from({ length: 12 }, () => { const l = new T.PointLight(0xffffff, 0, 1500, 1.6); runScene.add(l); return l; });
  const mats = {
    ch: new T.MeshStandardMaterial({ color: 0xC9CED4, roughness: .7 }), clip: new T.MeshStandardMaterial({ color: 0x3B6FD8, roughness: .7 }), key: new T.MeshStandardMaterial({ color: 0xE07A35, roughness: .7 }),
    wall: new T.MeshStandardMaterial({ color: 0xD8D4CC, roughness: .95, side: T.DoubleSide }), wood: new T.MeshStandardMaterial({ color: 0xE9E5DD, roughness: .9 }), bench: new T.MeshStandardMaterial({ color: 0xB98F5E, roughness: .85 }),
    strip: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }), white: new T.MeshStandardMaterial({ color: 0xFFFFFF, roughness: .5 }), bed: new T.LineBasicMaterial({ color: 0x7A8794 }),
  };
  let dirty = true, ribs = [];
  const V = a => new T.Vector3(a[0], a[1], a[2]);
  const clear = g => { while (g.children.length) { const c = g.children[0]; g.remove(c); if (c.geometry && !c.userData.shared) c.geometry.dispose(); } };
  function geo(r) {
    if (r.geo) return r.geo;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(r.mesh.pos, 3)); g.setIndex(new T.BufferAttribute(new Uint32Array(r.mesh.idx), 1));
    const f = g.toNonIndexed(); f.computeVertexNormals(); return (r.geo = f);
  }
  function put(kind, arg, mat, bx, by, bz, pos) {
    const m = new T.Mesh(geo(getPart(kind, arg)), mat); m.userData.shared = true;
    m.matrixAutoUpdate = false; m.matrix.makeBasis(bx, by, bz).setPosition(pos); parts.add(m);
  }
  const DEPTH = 292, setback = 40;                   // 11-1/2" shelf; run sits 40 mm back from its front edge
  const slab = (x0, y0, z0, x1, y1, z1, mat) => { const m = new T.Mesh(new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); room.add(m); };

  function buildRun() {
    clear(room); clear(parts); clear(glow); ribs = [];
    const W = lay.W, Zs = lay.Zs, y0 = -setback, y1 = DEPTH - setback, bz = P.benchIn * B.IN, low = Math.min(bz - 60, Zs - Math.max(lay.legDrop.l, lay.legDrop.r) - 60, Zs - 200, lay.troughs.length || lay.cradleAt ? P.troughEndIn * B.IN - 60 : Zs);
    slab(-12, y0 - 330, low, 0, y1, Zs + 260, mats.wall); slab(W, y0 - 330, low, W + 12, y1, Zs + 260, mats.wall); slab(-12, y1, low, W + 12, y1 + 12, Zs + 260, mats.wall);
    slab(0, y0, Zs, W, y1, Zs + 19, mats.wood);
    if (bz < Zs - 250) slab(12, y1 - 610, bz - 89, W - 12, y1, bz, mats.bench);
    if (lay.T > 0) { const h = P.cleatHIn * B.IN; slab(0, y0, Zs - h, lay.T, y1, Zs, mats.wood); slab(W - lay.T, y0, Zs - h, W, y1, Zs, mats.wood); }
    const e = +$('explode').value, tb = P.clipBase, Y = new T.Vector3(0, 1, 0), cw = B.chW(P);
    const at = (o, n, d) => V(o).addScaledVector(V(n), d);
    for (const c of lay.clips) { put('clip', {}, mats.clip, Y, V(c.t), V(c.n), at(c.o, c.n, -tb)); if (c.S) put('spacer', { T: c.S }, mats.clip, Y, V(c.t), V(c.n), at(c.o, c.n, -tb - c.S)); }
    for (const k of lay.keys) put('key', {}, mats.key, Y, V(k.t), V(k.n), at(k.o, k.n, -B.keyPlate(P) + e));
    for (const s of lay.pcs) put('straight', { L: s.L, ends: s.ends }, mats.ch, s.flip ? Y.clone().negate() : Y, V(s.t), V(s.n), at(s.o, s.n, 2 * e));
    for (const c of lay.endCaps) put('endCap', {}, mats.white, c.flip ? Y.clone().negate() : Y, V(c.t), V(c.n), at(c.o, c.n, P.floor - (P.ecT - P.stripT) / 2 + 3 * e).addScaledVector(V(c.t), -P.ecL));
    if (lay.cradleAt) { const c = lay.cradleAt; put('cradle', {}, mats.ch, Y, V(c.t), V(c.n), at(c.o, c.n, 0)); put('ctrlBox', {}, mats.white, Y, V(c.t), V(c.n), at(c.o, c.n, P.floor + 2 * e)); }
    for (const s of lay.troughs) {
      put('trough', { L: s.L }, mats.ch, Y, V(s.t), V(s.n), at(s.o, s.n, 2 * e));
      put('cap', { L: s.L }, mats.ch, Y.clone().negate(), V(s.t), V(s.n).negate(), at(s.o, s.n, B.troughH(P) + 3 * e));
    }
    for (const c of lay.corners) put('corner', {}, mats.ch, V(c.t), V(c.n), Y, at(c.o, c.n, 2 * e).addScaledVector(V(c.t), -2 * e).addScaledVector(Y, -cw / 2));
    ribbon(3 * e); paint(performance.now());
  }

  // The strip as a run of short cross-sections so each zone can carry its own color.
  function ribbon(off) {
    let s0 = 0;
    for (const g of lay.strip) {
      const t = V(g.t), n = V(g.n), o = V(g.o), st = [];
      const add = (a, b, nx, ny, s) => st.push({ p: o.clone().addScaledVector(t, a).addScaledVector(n, b), n: t.clone().multiplyScalar(nx).addScaledVector(n, ny), s });
      if (g.kind === 'line') { const c = Math.max(1, Math.ceil(g.L / 12)); for (let i = 0; i <= c; i++) add(g.L * i / c, 0, 0, 1, s0 + g.L * i / c); s0 += g.L; }
      else {
        const R = P.bendR + P.floor, q = Math.PI / 2 * P.bendR;
        for (let i = 0; i <= 5; i++) add(B.TAN * i / 5, 0, 0, 1, s0 + B.TAN * i / 5);
        for (let i = 1; i <= 16; i++) { const a = Math.PI / 2 * i / 16; add(B.TAN + R * Math.sin(a), R - R * Math.cos(a), -Math.sin(a), Math.cos(a), s0 + B.TAN + q * i / 16); }
        for (let i = 1; i <= 5; i++) add(B.TAN + R, R + B.TAN * i / 5, -1, 0, s0 + B.TAN + q + B.TAN * i / 5);
        s0 += B.cornerStrip(P);
      }
      const shift = g.kind === 'line' ? n.clone().multiplyScalar(off) : n.clone().sub(t).multiplyScalar(off);
      const pos = [], idx = [], w = P.stripW / 2;
      st.forEach((q, i) => {
        for (const [y, d] of [[-w, P.floor], [-w, P.floor + P.stripT], [w, P.floor + P.stripT], [w, P.floor]]) { const v = q.p.clone().addScaledVector(q.n, d).add(shift); pos.push(v.x, v.y + y, v.z); }
        if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
      });
      const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.length), 3)); bg.setIndex(idx);
      glow.add(new T.Mesh(bg, mats.strip)); ribs.push({ bg, st, shift });
    }
    const all = ribs.flatMap(r => r.st.map(q => ({ q, shift: r.shift })));
    const total = s0 || 1;
    lamps.forEach((l, i) => {
      const s = total * (i + 0.5) / lamps.length, h = all.reduce((a, b) => Math.abs(b.q.s - s) < Math.abs(a.q.s - s) ? b : a);
      l.position.copy(h.q.p).addScaledVector(h.q.n, 45).add(h.shift); l.userData.s = h.q.s;
    });
  }

  function kelvin(K) {                               // Tanner Helland fit, display approximation only
    const t = K / 100, c = v => Math.max(0, Math.min(255, v)) / 255;
    const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332), g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
    return new T.Color(c(r), c(g), c(b));
  }
  const tmp = new T.Color(); let base = new T.Color();
  function colorAt(s, now) {
    if (!$('lit').checked) return tmp.setRGB(.55, .52, .4);
    const z = Math.floor(s / 50) * 50, b = 0.35 + 0.65 * P.bri / 100;
    if (P.fx === 'rainbow') return tmp.setHSL((((z / 1500 - now / 6000) % 1) + 1) % 1, 1, .55).multiplyScalar(b);
    if (P.fx === 'chase') { const u = (((z - now * 0.6) % 800) + 800) % 800 / 800; return tmp.copy(base).multiplyScalar(b * (0.08 + 0.92 * u * u)); }
    return tmp.copy(base).multiplyScalar(b);
  }
  function paint(now) {
    base = P.fx === 'white' ? kelvin(P.cct) : new T.Color(P.color);
    for (const r of ribs) { const a = r.bg.attributes.color; r.st.forEach((q, i) => { const c = colorAt(q.s, now); for (let k = 0; k < 4; k++) a.setXYZ(i * 4 + k, c.r, c.g, c.b); }); a.needsUpdate = true; }
    const on = $('lit').checked;
    lamps.forEach(l => { const c = colorAt(l.userData.s || 0, now); l.color.copy(c).convertSRGBToLinear(); l.intensity = on ? 0.2 * P.bri / 100 : 0; });
    amb.intensity = on ? .07 : .75; work.intensity = on ? .05 : .6; dirty = true;
  }

  let whole = true; ctl.addEventListener('start', () => { whole = false; });
  function view(k) {
    whole = k === 'all';
    const W = lay.W, Zs = lay.Zs, e = +$('explode').value, wide = Math.max(1, 1.25 / cam.aspect);
    let c, d;
    if (k === 'corner' && lay.corners.length) { const o = lay.corners[0].o; c = [o[0] + 60, 0, Zs - 60]; d = [150, -300, -90].map(v => v * wide); }
    else if (k === 'joint' && lay.keys.length) { const o = lay.keys[Math.floor(lay.keys.length / 2)].o; c = [o[0], 0, o[2] - e]; d = [90, -230, -120].map(v => v * wide); }
    else if (k === 'wire' && P.right) { const z = lay.cradleAt ? lay.cradleAt.o[2] + 60 : Zs - lay.legDrop.r; c = [W - 10, 0, z]; d = [-230, -270, 50].map(v => v * wide); }
    else { const h = Math.max(lay.legDrop.l, lay.legDrop.r, 300, lay.troughs.length || lay.cradleAt ? Zs - P.troughEndIn * B.IN : 0); c = [W / 2, 0, Zs - h / 2]; const f = 2 * Math.tan(cam.fov * Math.PI / 360); d = [-W * .06, -Math.max((W + 160) / (f * cam.aspect), (h + 260) / f), -60]; }
    ctl.target.set(...c); cam.position.set(c[0] + d[0], c[1] + d[1], c[2] + d[2]); ctl.update(); dirty = true;
  }
  let partMesh = null;
  function showPart(fit) {
    const it = list[Math.min(sel, list.length - 1)]; if (!it || !M) return;
    clear(partScene.userData.g || (partScene.userData.g = partScene.add(new T.Group()).children.slice(-1)[0]));
    const g = partScene.userData.g, r = getPart(it.kind, it.arg);
    partMesh = new T.Mesh(geo(r), it.kind === 'key' ? mats.key : it.kind === 'clip' || it.kind === 'spacer' ? mats.clip : mats.ch); partMesh.userData.shared = true; g.add(partMesh);
    const b = r.box, cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, h = 128;
    g.add(new T.LineLoop(new T.BufferGeometry().setFromPoints([[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new T.Vector3(cx + x, cy + y, -.1))), mats.bed));
    if (fit) { const s = Math.hypot(...[0, 1, 2].map(i => b.max[i] - b.min[i])) * Math.max(1, 1 / cam.aspect); ctl.target.set(cx, cy, 0); cam.position.set(cx + s * .9, cy - s * 1.1, s * .9); ctl.update(); }
    dirty = true;
  }

  // ---------------------------------------------------------------- section
  function drawSection() {
    const p = P, w = B.chW(p) / 2, i = w - p.lipT, tb = p.clipBase, k = 17, ch = B.chH(p), top = B.stackH(p);
    const VW = 880, VH = Math.max(330, top * k + 190), cx = VW / 2 - 50, base = VH - 70, X = x => cx + x * k, Yy = z => base - z * k;
    const poly = (pts, fill, op = 1) => `<polygon points="${pts.map(([x, z]) => X(x).toFixed(1) + ',' + Yy(z).toFixed(1)).join(' ')}" fill="${fill}" fill-opacity="${op}" stroke="var(--ink)" stroke-width="1"/>`;
    const xi = w + p.clipGap, xo = xi + p.armT, z1 = tb + ch + .15, zt = z1 + p.hook, tp = zt + p.hook * 1.6;
    const arm = s => poly([[s * xi, 0], [s * xo, 0], [s * xo, tp], [s * xi, tp], [s * (xi - p.hook), zt], [s * xi, z1]], 'var(--clip)', .75);
    const dimH = (x0, x1, z, up, t) => `<path d="M${X(x0)} ${Yy(z)}V${Yy(z) + up}M${X(x1)} ${Yy(z)}V${Yy(z) + up}M${X(x0)} ${Yy(z) + up}H${X(x1)}" stroke="var(--muted)" fill="none"/><text x="${(X(x0) + X(x1)) / 2}" y="${Yy(z) + up + (up > 0 ? 16 : -6)}" text-anchor="middle">${t}</text>`;
    const R = X(xo) + 24, dimV = (z0, z1b, n, t) => `<path d="M${X(w)} ${Yy(z0)}H${R + n}M${X(w)} ${Yy(z1b)}H${R + n}M${R + n} ${Yy(z0)}V${Yy(z1b)}" stroke="var(--muted)" stroke-width=".8" fill="none"/><text x="${R + n + 7}" y="${(Yy(z0) + Yy(z1b)) / 2 + 5}">${t}</text>`;
    const lab = (x, y, t, tx, tz) => `<path d="M${x + 4} ${y + 5}L${X(tx)} ${Yy(tz)}" stroke="var(--muted)" stroke-width=".8"/><text x="${x}" y="${y}" text-anchor="end">${t}</text>`;
    $('section').innerHTML = `<div><svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Cross-section through the strip, channel and clip">
      <rect x="0" y="${base}" width="${VW}" height="22" fill="var(--line)"/><text x="12" y="${base + 16}">Shelf or wall</text>
      ${poly([[-(w - .45), 0], [w - .45, 0], [w - .45, tb], [-(w - .45), tb]], 'var(--clip)', .75)}${arm(1)}${arm(-1)}
      ${poly([[-w, tb], [w, tb], [w, tb + ch], [i, tb + ch], [i, tb + p.floor], [-i, tb + p.floor], [-i, tb + ch], [-w, tb + ch]], 'var(--part)')}
      ${poly([[-p.stripW / 2, tb + p.floor], [p.stripW / 2, tb + p.floor], [p.stripW / 2, top], [-p.stripW / 2, top]], 'var(--glow)', .8)}
      ${dimH(-p.stripW / 2, p.stripW / 2, top, -16, `strip ${p.stripW.toFixed(1)}`)}${dimH(-i, i, top, -44, `pocket ${(2 * i).toFixed(1)}`)}
      ${dimH(-w, w, 0, 34, `channel ${(2 * w).toFixed(1)}`)}
      ${dimV(0, tb, 0, `clip ${tb}`)}${dimV(tb, tb + p.floor, 0, `floor ${p.floor}`)}${dimV(tb + p.floor, tb + ch, 0, `lip ${p.lipH}`)}${dimV(0, top, 84, `stack ${top.toFixed(1)} mm (${(top / 25.4).toFixed(2)}")`)}
      ${lab(130, Yy(top) + 10, 'Strip', -p.stripW / 2 + 1, top - 1.5)}${lab(130, Yy(tb + ch) + 4, 'Clip hook', -(xi - .2), zt)}${lab(130, Yy(tb + 1) + 2, 'Channel', -w + 1, tb + 1)}
    </svg>${lay.troughs.length ? troughSection() : ''}</div>`;
  }

  function troughSection() {
    const p = P, k = 17, w = B.chW(p) / 2, tb = p.clipBase, inn = B.troughInner(p), f = tb + p.floor, H = tb + B.troughH(p), VW = 880, VH = H * k + 130, cx = VW / 2 - 50, base = VH - 60;
    const X = a => cx + a * k, Z = z => base - z * k;
    const poly = (r, fill) => `<polygon points="${B.both(r).map(([a, z]) => X(a).toFixed(1) + ',' + Z(z).toFixed(1)).join(' ')}" fill="${fill}" stroke="var(--ink)"/>`;
    const xi = w + p.clipGap, xo = xi + p.armT, z1 = tb + B.chH(p) + .15, zt = z1 + p.hook, tp = zt + p.hook * 1.6;
    const arm = s => `<polygon points="${[[xi, 0], [xo, 0], [xo, tp], [xi, tp], [xi - p.hook, zt], [xi, z1]].map(([a, z]) => X(s * a) + ',' + Z(z)).join(' ')}" fill="var(--clip)" fill-opacity=".75" stroke="var(--ink)"/>`;
    const lab = (y, t, tx, tz) => `<path d="M134 ${y - 4}L${X(tx)} ${Z(tz)}" stroke="var(--muted)"/><text x="130" y="${y}" text-anchor="end">${t}</text>`;
    return `<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Cross-section through the wire trough and cap">
      <rect x="0" y="${base}" width="${VW}" height="22" fill="var(--line)"/><text x="12" y="${base + 16}">Right wall</text>
      ${poly([[w - .45, 0], [w - .45, tb]], 'var(--clip)')}${arm(1)}${arm(-1)}
      ${poly(B.troughProf(p).map(([a, z]) => [a, z + tb]), 'var(--part)')}
      ${poly(B.capProf(p).map(([a, z]) => [a, H - z]), 'var(--raise)')}
      <circle cx="${X(0)}" cy="${Z(f + p.wireD / 2)}" r="${p.wireD / 2 * k}" fill="var(--key)" stroke="var(--ink)"/>
      ${lab(Z(H) + 14, 'Cover', -w + 3, H - .6)}${lab(Z(f + 1), 'Trough', -w + .6, f + .6)}
      <text x="${X(xo) + 24}" y="${Z(f + inn / 2)}">room for wire ${B.wireW(p).toFixed(1)} x ${inn.toFixed(1)} mm</text><text x="${X(xo) + 24}" y="${Z(H) + 10}">stack ${H.toFixed(1)} mm</text>
    </svg>`;
  }

  // ---------------------------------------------------------------- panel
  function sync() {
    for (const k of [...NUM, ...TXT]) $(k).value = P[k]; for (const k of BOOL) $(k).checked = P[k];
    labels();
  }
  function labels() {
    $('cctV').textContent = P.cct + ' K'; $('briV').textContent = P.bri + '%';
    $('cct').disabled = P.fx !== 'white'; $('color').disabled = P.fx === 'white' || P.fx === 'rainbow';
    $('legLIn').disabled = P.autoLegs || !P.left; $('legRIn').disabled = P.autoLegs || !P.right; $('cleatHIn').disabled = !P.cleatTIn; $('trough').disabled = !P.right; $('box').disabled = !P.right; $('troughEndIn').disabled = !P.right || !(P.trough || P.box); $('wireD').disabled = !P.trough || !P.right;
  }
  const dl = rows => rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  function rebuild() {
    lay = B.layout(P); list = B.bom(P, lay); sel = Math.min(sel, list.length - 1);
    if (P.autoLegs) { $('legLIn').value = (lay.legDrop.l / B.IN).toFixed(2); $('legRIn').value = (lay.legDrop.r / B.IN).toFixed(2); }
    const rows = [['Strip used', `${inch(lay.need)} of ${inch(P.stripL)}`]];
    if (lay.cutAt !== null) rows.push(['Cut the strip at', lay.cutAt > 0 ? `${lay.cutAt} mm (${inch(lay.cutAt)})` : 'too short to cut']);
    if (P.left) rows.push(['Left leg ends', `${inch(lay.Zs - lay.legDrop.l)} off floor`]); if (P.right) rows.push(['Right leg ends', `${inch(lay.Zs - lay.legDrop.r)} off floor`]);
    if (lay.troughs.length || lay.cradleAt) rows.push(['Wire run ends', `${P.troughEndIn.toFixed(1)}" off floor`]);
    rows.push(['Stack off surface, strip', `${B.stackH(P).toFixed(1)} mm (${(B.stackH(P) / 25.4).toFixed(2)}")`]);
    $('fig').innerHTML = dl(rows);
    $('warn').innerHTML = [...new Set(lay.warn)].map(w => `<p class="warn">${w}</p>`).join('');
    if (!M) return;
    let cc = 0;
    $('bom').innerHTML = list.map((b, i) => { cc += getPart(b.kind, b.arg).volume / 1000 * b.qty; return `<div class="row"><b>${b.qty}×</b><button class="nm" data-i="${i}" aria-pressed="${tab === 'part' && i === sel}">${b.name}<small>${b.note}</small></button><button class="btn" data-x="${i}" aria-label="Export ${b.name}">STL</button></div>`; }).join('');
    $('mat').innerHTML = dl([['PLA if printed solid', `${Math.round(cc * 1.24)} g`], ['Screws, #6 flat head', lay.clips.length + (lay.cradleAt ? 2 : 0)]]);
    if (tab === 'section') drawSection(); if (tab === 'part') showPart(false);
    buildRun();
  }
  let timer;
  function onInput(e) {
    const el = e.target, k = el.id;
    if (k === 'explode') { buildRun(); return; } if (k === 'lit') { paint(performance.now()); return; }
    if (NUM.includes(k)) { let v = parseFloat(el.value); if (!isFinite(v)) return; if (el.min !== '' && v < +el.min) { if (e.type === 'input') return; v = +el.min; } if (el.max && v > +el.max) v = +el.max; P[k] = v; if (e.type === 'change') el.value = v; }
    else if (BOOL.includes(k)) { if (k === 'autoLegs' && !el.checked) for (const q of ['legLIn', 'legRIn']) if (+$(q).value > 0) P[q] = +$(q).value; P[k] = el.checked; } else if (TXT.includes(k)) P[k] = el.value; else return;
    labels(); save();
    if (['fx', 'color', 'cct', 'bri'].includes(k)) { paint(performance.now()); return; }
    clearTimeout(timer); timer = setTimeout(rebuild, 160);
  }
  document.addEventListener('input', onInput); document.addEventListener('change', onInput);
  function setTab(t) {
    tab = t; document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t));
    $('section').hidden = t !== 'section'; $('over').hidden = t !== 'run';
    document.querySelectorAll('.nm').forEach((b, i) => b.setAttribute('aria-pressed', t === 'part' && i === sel));
    if (t === 'section') drawSection(); if (t === 'part') showPart(true); if (t === 'run') view('all');
  }

  // ---------------------------------------------------------------- export
  function cutList() {
    const o = ['LIGHT BAR CUT LIST', '', `Wall to wall ${P.wallIn}", shelf underside ${P.shelfIn}"`, `Strip ${P.stripW} x ${P.stripT} mm, ${lay.need.toFixed(0)} mm used of ${P.stripL}`];
    if (lay.cutAt) o.push(`Cut the strip at ${lay.cutAt} mm (marks every ${P.cutPitch} mm)`);
    if (P.left) o.push(`Left leg ends ${inch(lay.Zs - lay.legDrop.l)} off the floor`); if (P.right) o.push(`Right leg ends ${inch(lay.Zs - lay.legDrop.r)} off the floor`);
    if (lay.troughs.length || lay.cradleAt) o.push(`Wire run ends ${P.troughEndIn}" off the floor`);
    o.push('', 'PRINT', ...list.map(b => `${String(b.qty).padStart(3)} x ${b.name} (${b.note})`), '', `Screws: ${lay.clips.length + (lay.cradleAt ? 2 : 0)} x #6 flat head. Check length against shelf thickness.`, ...(lay.tall ? [`${lay.tall} of them pass through a ${lay.T.toFixed(1)} mm spacer: use screws that much longer there.`, 'Glue one half of each splice key below the cleats; nothing behind it holds it in.'] : []),
      '', 'CLIP CENTERS', ...lay.clips.map(c => c.run === 'Shelf' ? `Shelf: ${inch(c.o[0])} from left wall` : `${c.run}: ${inch(lay.Zs - c.o[2])} below shelf${c.S ? ', on spacer' : ''}`));
    if (lay.cradleAt) o.push(`Controller cradle: center ${inch(lay.Zs - lay.cradleAt.o[2])} below shelf, right wall`);
    if (lay.warn.length) o.push('', 'WARNINGS', ...lay.warn);
    return o.join('\r\n') + '\r\n';
  }
  async function saveFile(name, data, type) {
    if (window.claude && window.claude.use) {
      const d = await window.claude.use('downloads'); if (!d) return say('Saving files is not available in this view.');
      if (!/\.zip$/.test(name)) { data = G.zipStore([{ name, data }]); name = name.replace(/\.\w+$/, '') + '.zip'; }
      await d.save({ filename: name, data: new Blob([data], { type: 'application/zip' }) });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    say('Saved ' + name);
  }
  const say = t => { $('msg').textContent = t; };
  const guard = f => async (...a) => { if (!M) return say('Geometry engine is still loading.'); clearTimeout(timer); rebuild(); try { await f(...a); } catch (e) { if (!e || e.code !== 'declined') say('Save failed: ' + (e && (e.message || e.code) || e)); } };
  const bundle = items => items.flatMap(b => { const m = getPart(b.kind, b.arg).mesh, n = `${b.qty}x_${b.file}`; return [{ name: `3mf/${n}.3mf`, data: G.to3MF(m, b.file) }, { name: `stl/${n}.stl`, data: G.toSTL(m, b.file) }]; });
  $('all').onclick = guard(() => saveFile('light-bar.zip', G.zipStore([...bundle(list), { name: 'cut-list.txt', data: new TextEncoder().encode(cutList()) }]), 'application/zip'));
  $('kit').onclick = guard(() => saveFile('light-bar-fit-test.zip', G.zipStore(bundle([{ kind: 'straight', arg: { L: 100, ends: 1 }, qty: 2, file: 'end-straight-100mm' }, { kind: 'corner', arg: {}, qty: 1, file: 'inside-corner' }, { kind: 'key', arg: {}, qty: 1, file: 'splice-key' }, { kind: 'clip', arg: {}, qty: 1, file: 'mount-clip' }, ...(P.trough && P.right ? [{ kind: 'trough', arg: { L: 100 }, qty: 1, file: 'wire-trough-100mm' }, { kind: 'cap', arg: { L: 100 }, qty: 1, file: 'trough-cover-100mm' }] : []), ...(P.box && P.right ? [{ kind: 'cradle', arg: {}, qty: 1, file: 'controller-cradle' }] : [])])), 'application/zip'));
  const one = guard(i => { const b = list[i]; return saveFile(`${b.qty}x_${b.file}.stl`, G.toSTL(getPart(b.kind, b.arg).mesh, b.file), 'model/stl'); });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) setTab(b.dataset.tab); if (b.dataset.view) view(b.dataset.view); if (b.dataset.x) one(+b.dataset.x);
    if (b.dataset.i) { sel = +b.dataset.i; setTab('part'); }
    if (b.id === 'reset') { P = fresh(); sync(); save(); rebuild(); }
  });

  // ---------------------------------------------------------------- loop, boot
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function size() { const r = stage.getBoundingClientRect(); if (!r.width) return; ren.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); dirty = true; if (whole && lay && tab === 'run') view('all'); }
  new ResizeObserver(size).observe(stage);
  function loop(now) {
    requestAnimationFrame(loop);
    if (tab === 'run' && lay && !still && $('lit').checked && (P.fx === 'rainbow' || P.fx === 'chase')) paint(now);
    if (!dirty || tab === 'section') return; dirty = false; ren.render(tab === 'part' ? partScene : runScene, cam);
  }
  async function start(kept) {
    try { merge(JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* none */ }
    merge(kept && kept.P); sync(); size(); lay = B.layout(P); say('Loading geometry engine.');
    try {
      const bin = Uint8Array.from(atob($('mfwasm').textContent.trim()), c => c.charCodeAt(0));
      M = await window.ManifoldModule({ wasmBinary: bin, locateFile: () => 'manifold.wasm' }); M.setup(); say('');
    } catch (e) { return say('Geometry engine failed to load: ' + (e.message || e)); }
    rebuild(); view('all'); requestAnimationFrame(loop);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ P: { ...P, rev: REV } }));
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
  window.__lightbar = { get P() { return P; }, get lay() { return lay; }, cutList };
})();
