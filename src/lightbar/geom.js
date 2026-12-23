// LED channel geometry and run layout. Pure functions over a Manifold wasm instance. Units: mm.
// Straight-part frame: X across the strip, Y along the run, Z out from the mounting surface.
// The channel back is Z=0 in its own frame; clips and keys sit behind it.
(function (root) {
  'use strict';
  const IN = 25.4;

  const DEFAULTS = {
    // strip, measured: 0.50 x 0.27 in. Length, cut spacing and bend radius are still unmeasured.
    stripW: 12.7, stripT: 6.86, stripL: 2987, cutPitch: 100, bendR: 75, jogR: 120,
    // channel
    clr: 0.4, lipT: 1.6, lipH: 2.5, floor: 2.4, holeD: 8, holePitch: 25,
    // printing
    maxLen: 240, jointGap: 0.3, pegClr: 0.15, clipsPer: 1,
    // clip: 3.2 mm base takes a flush #6 flat head
    clipBase: 3.2, clipGap: 0.15, hook: 1.0, armT: 1.6, armL: 16, screwD: 3.9, headD: 7.4,
    // site, inches
    wallIn: 64.2, shelfIn: 67, cleatTIn: 0.5, cleatHIn: 3.3125, legLIn: 27, legRIn: 27, autoLegs: true, left: true, right: true,
    // wire trough: down from the right leg, then along the wall toward the front to the controller
    trough: true, wireZIn: 33.5, wireRunIn: 7, wireD: 4.45, capT: 1.2,
    // light end cap 0.60 x 0.33 in and controller 1.50 x 3.81 in measured, 0.605 in thick; ecL and capR are estimates
    ecW: 15.24, ecT: 8.38, ecL: 13, capR: 3, box: true, boxW: 38.1, boxL: 96.77, boxT: 15.37,
  };
  const END = 12.5, TAN = 50;                       // first hole from an end; corner tangent length
  const KEY_HALF = END + 25 + 6;                    // key reaches just past the second hole
  const CLIP_HALF = p => p.armL + 3;

  const chW = p => p.stripW + 2 * p.clr + 2 * p.lipT;
  const chH = p => p.floor + p.lipH;
  const cornerE = p => TAN + p.bendR + p.floor;     // corner leg, from the end to the other back plane
  // S-jog in the corner's wall leg: runs down the cleat face, then drops back to the wall below it.
  // Both bends hold jogR at the strip back. It passes the cleat's bottom edge at least 2.2 mm clear, for paint and caulk.
  function jog(p) {
    const T = p.cleatTIn * IN; if (!(T > 0)) return null;
    const r1 = p.jogR - p.floor, r2 = p.jogR + p.floor, th = Math.min(Math.PI / 4, Math.acos(Math.max(-1, 1 - T / (r1 + r2))));
    const mid = Math.max(0, (T - (r1 + r2) * (1 - Math.cos(th))) / Math.sin(th)), drop = Math.max(0.1, Math.min(T, p.clipBase - 2.2));
    const len = (r1 + r2) * Math.sin(th) + mid * Math.cos(th), lead = Math.sqrt(r1 * r1 - (r1 - drop) ** 2);
    return { T, th, r1, r2, mid, len, y0: Math.max(p.bendR + p.floor, p.cleatHIn * IN - p.clipBase - lead) };
  }
  // Channel back through the corner, shelf end to wall end: position, normal toward the light, strip length so far.
  function cornerPath(p) {
    const Rb = p.bendR + p.floor, J = jog(p), out = [{ x: 0, y: 0, nx: 0, ny: 1, s: 0 }];
    let x = 0, y = 0, a = 0, s = 0;                  // a: heading, 0 = along the shelf, 90° = down the wall
    const push = () => out.push({ x, y, nx: -Math.sin(a), ny: Math.cos(a), s });
    const go = L => { if (L > 1e-6) { x += L * Math.cos(a); y += L * Math.sin(a); s += L; push(); } };
    const turn = (ang, r, n) => {                   // r: channel-back radius; ang > 0 bends toward the light
      const q = Math.sign(ang), cx = x - q * r * Math.sin(a), cy = y + q * r * Math.cos(a), a0 = a;
      for (let k = 1; k <= n; k++) { a = a0 + ang * k / n; x = cx + q * r * Math.sin(a); y = cy - q * r * Math.cos(a); s += Math.abs(ang) / n * (r - q * p.floor); push(); }
    };
    go(TAN); turn(Math.PI / 2, Rb, 64);
    if (J) { go(J.y0 - Rb); turn(-J.th, J.r1, 24); go(J.mid); turn(J.th, J.r2, 24); }
    go(TAN); return out;
  }
  const cornerStrip = p => cornerPath(p).at(-1).s;
  const cornerV = p => cornerPath(p).at(-1).y;      // wall leg, from the shelf-side back plane down
  const stackH = p => p.clipBase + p.floor + p.stripT;

  // Holes keep a fixed offset at both ends (the keys use them) and share out the middle.
  function holeYs(L, pitch) {
    if (L < 2 * END + 10) return [L / 2];
    const a = END + 25, b = L - END - 25;
    if (b - a < 10) return L >= 60 ? [END, L - END] : [L / 2];
    const n = Math.max(1, Math.round((b - a) / pitch)), out = [END];
    for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n);
    return out.concat(L - END);
  }

  const box = (M, K, x0, y0, z0, x1, y1, z1) => K(K(M.Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
  const prismY = (M, K, pts, y0, y1) => {           // pts are [x, z]; extruded along +Y
    const cs = K(M.CrossSection.ofPolygons([pts.map(([x, z]) => [x, -z])], 'EvenOdd'));
    return K(K(K(cs.extrude(y1 - y0)).rotate([-90, 0, 0])).translate([0, y0, 0]));
  };

  // At a lit end the lips come off and the floor steps down, since the light's end cap is wider and
  // thicker than the strip. The depth assumes the cap is proud equally front and back.
  const reliefL = p => p.ecL + 3;
  const reliefZ = p => Math.max(1, p.floor - Math.max(0, (p.ecT - p.stripT) / 2 + 0.25));
  function straight(M, K, p, L, ends) {
    const w = chW(p) / 2, i = w - p.lipT, h = chH(p), c = 0.4;
    const prof = [[-w, 0], [w, 0], [w, h - c], [w - c, h], [i + c, h], [i, h - c], [i, p.floor], [-i, p.floor], [-i, h - c], [-i - c, h], [-w + c, h], [-w, h - c]];
    const holes = holeYs(L, p.holePitch).map(y => K(K(M.Manifold.cylinder(p.floor + 2, p.holeD / 2, p.holeD / 2, 48)).translate([0, y, -1])));
    if (ends) holes.push(box(M, K, -w - 1, L - reliefL(p), reliefZ(p), w + 1, L + 1, h + 1));
    if (ends > 1) holes.push(box(M, K, -w - 1, -1, reliefZ(p), w + 1, reliefL(p), h + 1));
    return K(prismY(M, K, prof, 0, L).subtract(K(M.Manifold.union(holes))));
  }

  // Inside corner, printed on its side. Frame: enters along +X (shelf) with its back on Y=0, leaves along +Y (wall).
  // The upper lip is a 45° wedge so it needs no support.
  function corner(M, K, p) {
    const W = chW(p), path = cornerPath(p), S = path.at(-1).s;
    const line = d => path.map(q => [q.x + q.nx * d, q.y + q.ny * d]);
    const slab = (d, z0, z1) => K(K(K(M.CrossSection.ofPolygons([line(0).concat(line(d).reverse())], 'NonZero')).extrude(z1 - z0)).translate([0, 0, z0]));
    const parts = [slab(p.floor, 0, W), slab(p.floor + p.lipH, 0, p.lipT)];
    const steps = Math.max(1, Math.round(p.lipT / 0.2)), z = W - p.lipT;
    for (let k = 0; k < steps; k++) parts.push(slab(p.floor + Math.min(p.lipH, p.lipT * (k + 1) / steps), z + p.lipT * k / steps, k === steps - 1 ? W : z + p.lipT * (k + 1) / steps + 0.01));
    const hole = s => {                             // removal hole square to the strip, s along it
      const i = Math.max(1, path.findIndex(q => q.s >= s)), a = path[i - 1], b = path[i], u = (s - a.s) / (b.s - a.s), mix = k => a[k] + (b[k] - a[k]) * u, m = p.floor / 2;
      return K(K(K(M.Manifold.cylinder(p.floor + 2, p.holeD / 2, p.holeD / 2, 48, true)).rotate([0, 90, Math.atan2(mix('ny'), mix('nx')) * 180 / Math.PI])).translate([mix('x') + mix('nx') * m, mix('y') + mix('ny') * m, W / 2]));
    };
    const Lm = S - 2 * TAN, n = Math.max(1, Math.round(Lm / 25)), at = [END, END + 25, S - END - 25, S - END];
    for (let k = 0; k < n; k++) at.push(TAN + Lm * (k + 0.5) / n);
    return K(K(M.Manifold.union(parts)).subtract(K(M.Manifold.union(at.map(hole)))));
  }

  // Splice key: sits in the clip-height gap behind the channel, four pegs up into the end holes.
  // The inner pair is short enough to stay under a relieved floor.
  // Centred on the joint at Y=0; plate back at Z=0, channel back at Z=plate.
  const keyPlate = p => p.clipBase - 0.4;
  function key(M, K, p) {
    const t = keyPlate(p), w = Math.min(chW(p) / 2 - 1, p.holeD / 2 + 2.5), r = (p.holeD - p.pegClr) / 2;
    const parts = [box(M, K, -w, -KEY_HALF, 0, w, KEY_HALF, t)];
    for (const s of [-1, 1]) for (const y of [END, END + 25]) {
      const yy = s * (y + p.jointGap / 2), ph = (y === END ? reliefZ(p) : p.floor) - 0.4, c = Math.min(0.6, ph / 2);
      parts.push(K(K(M.Manifold.cylinder(ph - c + 0.03, r, r, 48)).translate([0, yy, t - 0.01])));
      parts.push(K(K(M.Manifold.cylinder(c, r, r - c, 48)).translate([0, yy, t + ph - c])));
    }
    return K(M.Manifold.union(parts));
  }

  // Screw-down clip. Four spring arms run along the channel and flex in the layer plane.
  // Hooks close over the lip tops, so a clip lands anywhere along a channel of any length.
  function clip(M, K, p) {
    const w = chW(p) / 2, xi = w + p.clipGap, xo = xi + p.armT, Lc = CLIP_HALF(p), t = p.clipBase;
    const z1 = t + chH(p) + 0.15, zt = z1 + p.hook, top = zt + p.hook * 1.6;
    const parts = [box(M, K, -(w - 0.45), -Lc, 0, w - 0.45, Lc, t)];
    for (const s of [-1, 1]) {
      const x = v => s * v, wall = [x(xi), x(xo)].sort((a, b) => a - b);
      parts.push(box(M, K, wall[0], -Lc, 0, wall[1], Lc, z1));
      const a = [x(w - 1), x(xi + 0.5)].sort((m, n) => m - n);
      parts.push(box(M, K, a[0], -3, 0, a[1], 3, t));                       // centre anchor
      let hk = [[x(xi), z1], [x(xi - p.hook), zt], [x(xi), top], [x(xo), top], [x(xo), z1 - 0.5], [x(xi), z1 - 0.5]];
      if (s < 0) hk = hk.reverse();
      for (const y of [[-Lc, -Lc + 6], [Lc - 6, Lc]]) parts.push(prismY(M, K, hk, y[0], y[1]));
    }
    const hr = p.headD / 2, sr = p.screwD / 2, cd = hr - sr;                  // ~90° countersink
    const cuts = [K(K(M.Manifold.cylinder(t + 2, sr, sr, 48)).translate([0, 0, -1])),
      K(K(M.Manifold.cylinder(cd, sr, hr, 48)).translate([0, 0, t - 0.2 - cd])),
      K(K(M.Manifold.cylinder(1, hr, hr, 48)).translate([0, 0, t - 0.2]))];
    return K(K(M.Manifold.union(parts)).subtract(K(M.Manifold.union(cuts))));
  }

  // Wire trough: the channel's outside width and lips, so clips and keys are shared, with inner
  // walls standing clear of the clip hooks and a groove near the floor for the cover to snap into.
  // The cover takes the light's end-cap profile: same width, same face height, same edge radius.
  const TW = 1.2, LEG = 0.8, BUMP = 0.4, GAP = 0.15, SHO = 2;   // SHO: cover shoulder depth over the walls
  const troughH = p => p.floor + Math.max((p.stripT + p.ecT) / 2, p.wireD + 0.6 + p.capT, p.lipH + 2.95 + SHO, 7.6);   // 7.6 keeps the cover legs long enough to flex
  const troughInner = p => troughH(p) - p.floor - p.capT;
  const troughX = p => chW(p) / 2 - p.hook - 0.35 - TW;     // half width between the walls
  const wireW = p => 2 * (troughX(p) - GAP - LEG);          // clear width between the cover legs
  const capStrain = p => 1.5 * LEG * (BUMP - GAP) / (troughH(p) - SHO - p.floor - 1) ** 2;
  // Right half of each profile, [x, z]; the drawing uses the same points.
  function troughProf(p) {
    const w = chW(p) / 2, x = troughX(p), f = p.floor, h = chH(p), t = troughH(p) - SHO, g = f + 1;
    return [[w, 0], [w, h], [x + TW, h], [x + TW, t], [x, t], [x, g + 0.7], [x + 0.45, g + 0.1], [x + 0.45, g - 0.1], [x, g - 0.7], [x, f]];
  }
  // Cover in its print frame, face at Z=0. The radius breaks to a 45° tangent near the bed (within 0.3 mm of a true R3).
  function capProf(p) {
    const hw = Math.min(chW(p) / 2, Math.max(p.ecW / 2, troughX(p) + TW + 0.3)), R = Math.max(0.5, Math.min(p.capR, hw - 2)), H = troughH(p);
    const x = troughX(p) - GAP, tip = H - p.floor - 0.3, g = H - p.floor - 1, r = [[hw - R * (2 - Math.SQRT2), 0]];
    for (let k = 0; k <= 10; k++) { const a = Math.PI / 4 * (1 - k / 10), z = R - R * Math.sin(a); if (z < SHO) r.push([hw - R + R * Math.cos(a), z]); }
    r.push([R > SHO ? hw - R + Math.sqrt(R * R - (R - SHO) ** 2) : hw, SHO]);
    return r.concat([[x, SHO], [x, g - 0.5], [x + BUMP, g], [x - 0.15, tip], [x - LEG, tip], [x - LEG, p.capT]]);
  }
  const both = r => r.concat(r.map(([a, b]) => [-a, b]).reverse());
  function trough(M, K, p, L) {
    const f = p.floor, ys = L >= 88 ? [...new Set([END, END + 25, L - END - 25, L - END])] : L >= 48 ? [END, END + 25] : [L / 2];
    const holes = ys.map(y => K(K(M.Manifold.cylinder(f + 2, p.holeD / 2, p.holeD / 2, 48)).translate([0, y, -1])));
    return K(prismY(M, K, both(troughProf(p)), 0, L).subtract(K(M.Manifold.union(holes))));
  }
  const cap = (M, K, p, L) => prismY(M, K, both(capProf(p)), 0, L);

  // Flat 90° elbow for the trough and its cover, one piece with both legs. a and b run from each end to
  // the corner of the centreline. Enters along +Y, turns toward side q (-1 or +1) in X.
  const ELR = 20;
  function elbowSweep(M, K, prof, a, b, q) {
    const st = [[0, 0, 0]], n = 32;                 // stations: x, y, heading
    for (let k = 0; k <= n; k++) { const h = Math.PI / 2 * k / n; st.push([q * ELR * (1 - Math.cos(h)), a - ELR + ELR * Math.sin(h), h]); }
    st.push([q * b, a, Math.PI / 2]);
    const N = st.length - 1, cs = K(M.CrossSection.ofPolygons([prof.map(([x, z]) => [x, -z])], 'EvenOdd'));
    return K(K(K(cs.extrude(N, N - 1)).rotate([-90, 0, 0])).warp(v => {
      const [x, y, h] = st[Math.max(0, Math.min(N, Math.round(v[1])))], c = v[0];
      v[0] = x + c * Math.cos(h); v[1] = y - q * c * Math.sin(h);
    }));
  }
  function elbow(M, K, p, e) {                      // ka, kb: peg holes where a key joins that end
    const at = []; if (e.ka) at.push([0, END], [0, END + 25]); if (e.kb) at.push([-(e.b - END), e.a], [-(e.b - END - 25), e.a]);
    const s = elbowSweep(M, K, both(troughProf(p)), e.a, e.b, -1); if (!at.length) return s;
    return K(s.subtract(K(M.Manifold.union(at.map(([x, y]) => K(K(M.Manifold.cylinder(p.floor + 2, p.holeD / 2, p.holeD / 2, 48)).translate([x, y, -1])))))));
  }
  // The cover's snap legs stop short of the bend: a curved leg is too stiff to flex.
  function elbowCap(M, K, p, e) {
    const w = chW(p) / 2 + 1, y = e.a - ELR;
    return K(elbowSweep(M, K, both(capProf(p)), e.a, e.b, 1).subtract(box(M, K, -w, y - 1, SHO, ELR + 1, e.a + w, 40)));
  }

  // Controller cradle: slot-shaped tray on the wall. Two side arms flex along their length and hook
  // over the box; both ends are open for the cable boots. Frame: X across, Y along the run, Z off the wall.
  const BX = { clr: 0.4, wall: 2, arm: 1.8, hook: 1.3, gate: 14 };
  const cradleL = p => p.boxL + 2 * (BX.clr + BX.wall);
  function obround(M, K, w, l, h, z) {
    const r = w / 2, s = Math.max(0.01, l / 2 - r), pts = [];
    for (let k = 0; k <= 48; k++) { const a = Math.PI * k / 48; pts.push([r * Math.cos(a), s + r * Math.sin(a)]); }
    for (let k = 0; k <= 48; k++) { const a = Math.PI + Math.PI * k / 48; pts.push([r * Math.cos(a), -s + r * Math.sin(a)]); }
    return K(K(K(M.CrossSection.ofPolygons([pts], 'NonZero')).extrude(h)).translate([0, 0, z]));
  }
  function cradle(M, K, p) {
    const f = p.floor, bw = p.boxW + 2 * BX.clr, bl = p.boxL + 2 * BX.clr, s = (p.boxL - p.boxW) / 2, xi = bw / 2, xo = xi + BX.arm;
    const La = s - 3, zh = f + p.boxT + 0.3, zt = zh + BX.hook, top = zt + BX.hook * 1.6, big = p.boxL;
    let ring = K(obround(M, K, bw + 2 * BX.wall, bl + 2 * BX.wall, f + 6, 0).subtract(obround(M, K, bw, bl, 20, f)));
    const cuts = [box(M, K, -BX.gate / 2, -big, f, BX.gate / 2, big, f + 20)];
    for (const q of [-1, 1]) { const e = [q * (xi - 0.6), q * (xo + 5)].sort((a, b) => a - b); cuts.push(box(M, K, e[0], -s, -1, e[1], s, f + 20)); }
    const cd = (p.headD - p.screwD) / 2;
    for (const y of [-s * 0.8, s * 0.8]) cuts.push(K(K(M.Manifold.cylinder(f + 2, p.screwD / 2, p.screwD / 2, 48)).translate([0, y, -1])),
      K(K(M.Manifold.cylinder(cd, p.screwD / 2, p.headD / 2, 48)).translate([0, y, f - 0.2 - cd])), K(K(M.Manifold.cylinder(1, p.headD / 2, p.headD / 2, 48)).translate([0, y, f - 0.2])));
    ring = K(ring.subtract(K(M.Manifold.union(cuts))));
    const parts = [ring];
    for (const q of [-1, 1]) {
      const wx = [q * xi, q * xo].sort((a, b) => a - b), ax = [q * (xi - 2), q * (xi + 0.5)].sort((a, b) => a - b);
      parts.push(box(M, K, wx[0], -La, 0, wx[1], La, zh), box(M, K, ax[0], -4, 0, ax[1], 4, f));
      let hk = [[q * xi, zh - 0.5], [q * xi, zh], [q * (xi - BX.hook), zt], [q * xi, top], [q * xo, top], [q * xo, zh - 0.5]];
      if (q > 0) hk = hk.reverse();
      for (const y of [[-La, -La + 8], [La - 8, La]]) parts.push(prismY(M, K, hk, y[0], y[1]));
    }
    return K(M.Manifold.union(parts));
  }
  // Stand-ins for the bought parts, for the preview and the checks.
  const ctrlBox = (M, K, p) => obround(M, K, p.boxW, p.boxL, p.boxT, 0);
  function endCap(M, K, p) {
    const h = p.ecW / 2, R = Math.min(p.capR, h - 1), r = [[h - 0.5, 0], [h, 0.5]];
    for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 * k / 10; r.push([h - R + R * Math.cos(a), p.ecT - R + R * Math.sin(a)]); }
    return prismY(M, K, both(r), 0, p.ecL);
  }

  const BUILD = {
    straight: (M, K, p, a) => straight(M, K, p, a.L, a.ends), trough: (M, K, p, a) => trough(M, K, p, a.L), cap: (M, K, p, a) => cap(M, K, p, a.L), cradle, ctrlBox, endCap, corner, elbow, elbowCap, key, clip,
  };
  function part(M, p, kind, arg) {
    const bin = [], K = o => (bin.push(o), o);
    try {
      const s = BUILD[kind](M, K, p, arg || {});
      const st = s.status(), b = s.boundingBox();
      return { mesh: root.TrayGeom.meshArrays(s), volume: s.volume(), ok: st === 'NoError' || (st && st.value === 0), pieces: K(s).decompose().map(K).length, box: b };
    } finally { new Set(bin).forEach(o => { try { o.delete(); } catch (e) { /* freed */ } }); }
  }

  // ---- layout: site dimensions in, placed parts and cut list out ----
  // World: X along the shelf from the left wall, Y front to back, Z up from the floor.
  function layout(p) {
    const W = p.wallIn * IN, Zs = p.shelfIn * IN, E = cornerE(p), Vc = cornerV(p), tb = p.clipBase, T = p.cleatTIn * IN, warn = [];
    const xL = tb, xR = W - tb, end = 8;              // legs run on the wall itself; the corner jogs over the cleat
    const sx0 = p.left ? T + tb + E : end, sx1 = p.right ? W - T - tb - E : W - end;
    const shelf = sx1 - sx0, nLeg = (p.left ? 1 : 0) + (p.right ? 1 : 0);
    const fixed = Math.max(0, shelf) + nLeg * cornerStrip(p);
    let legs = { l: 0, r: 0 };
    if (p.autoLegs) { const s = nLeg ? (p.stripL - fixed) / nLeg : 0; legs = { l: p.left ? s : 0, r: p.right ? s : 0 }; }
    else legs = { l: p.left ? p.legLIn * IN - tb - Vc : 0, r: p.right ? p.legRIn * IN - tb - Vc : 0 };
    for (const k of ['l', 'r']) if ((k === 'l' ? p.left : p.right) && legs[k] < 0) { warn.push(`${k === 'l' ? 'Left' : 'Right'} leg is shorter than the corner piece (${((tb + Vc) / IN).toFixed(1)}").`); legs[k] = 0; }
    if (shelf < 0) warn.push('The shelf is too short for two corners at this bend radius.');

    if (nLeg && Vc > 250) warn.push('The corner with its cleat jog is too long for a 256 mm bed: reduce the jog or corner radius.');

    const pcs = [], clips = [], keys = [], corners = [], strip = [], sizes = new Map(), troughs = [], tSizes = new Map(), endCaps = []; let cradleAt = null, elbowAt = null;
    // A run: origin, travel t, outward normal n. Channel local X = t × n.
    if (reliefZ(p) + 1e-6 > p.floor - (p.ecT - p.stripT) / 2) warn.push('The end cap is too thick for this floor: raise the floor thickness.');
    const add3 = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
    function run(name, o, t, n, L, kA, kB, wire, litA, litB) {
      if (L < 1) return;
      if (litA) endCaps.push({ o, t: t.map(v => -v || 0), n, flip: true }); if (litB) endCaps.push({ o: add3(o, t, L), t, n });
      const count = Math.max(1, Math.ceil((L - 0.01) / p.maxLen)), pitch = L / count, len = pitch - p.jointGap;
      const sz = wire ? tSizes : sizes;
      const tally = e => { const id = len.toFixed(1) + '/' + e, s = sz.get(id) || { L: len, ends: e, qty: 0, runs: [] }; s.qty++; if (!s.runs.includes(name)) s.runs.push(name); sz.set(id, s); };
      for (let i = 0; i < count; i++) {
        const y0 = i * pitch + p.jointGap / 2, a = i > 0 || kA, b = i < count - 1 || kB;
        const la = litA && i === 0, lb = litB && i === count - 1, ends = (la ? 1 : 0) + (lb ? 1 : 0); tally(ends);
        // the relief is modelled at the far end, so a piece lit at its start goes in turned end for end
        (wire ? troughs : pcs).push(la && !lb ? { run: name, L: len, ends, flip: true, o: add3(o, t, y0 + len), t: t.map(v => -v || 0), n } : { run: name, L: len, ends, o: add3(o, t, y0), t, n });
        if (i > 0) keys.push({ o: add3(o, t, i * pitch), t, n });
        const half = CLIP_HALF(p), off = (k, lit) => Math.max(k ? KEY_HALF + half + 2 : half + 3, lit ? reliefL(p) + half + 2 : 0), lo = y0 + off(a, la), hi = y0 + len - off(b, lb);
        let at = p.clipsPer > 1 && hi - lo >= 2 * half + 4 ? [lo, hi] : hi >= lo ? [(lo + hi) / 2] : [];
        if (!at.length && !wire) warn.push(`${name} pieces are too short (${len.toFixed(0)} mm) to fit a clip between keys.`);
        for (const c of at) clips.push({ run: name, o: add3(o, t, c), t, n });
      }
      if (!wire) strip.push({ kind: 'line', o, t, n, L });
    }
    const U = [0, 0, 1], D = [0, 0, -1], X = [1, 0, 0], Xm = [-1, 0, 0], Fr = [0, -1, 0], zb = Zs - tb;
    // One corner part serves both sides: it always enters from the shelf, so the left one is turned over.
    const cor = (o, t, rev) => { corners.push({ o, t, n: D }); strip.push({ kind: 'arc', o, t, n: D, rev }); };
    if (p.left) {
      const L = legs.l;
      run('Left wall', [xL, 0, zb - Vc - L], U, X, L, false, true, false, true, false);
      if (L >= 1) keys.push({ o: [xL, 0, zb - Vc], t: U, n: X });
      cor([sx0, 0, zb], Xm, true);
      keys.push({ o: [sx0, 0, zb], t: X, n: D });
    }
    if (shelf > 0) run('Shelf', [sx0, 0, zb], X, D, shelf, p.left, p.right, false, !p.left, !p.right);
    if (p.right) {
      keys.push({ o: [sx1, 0, zb], t: X, n: D });
      cor([sx1, 0, zb], X, false);
      const L = legs.r;
      if (L >= 1) keys.push({ o: [xR, 0, zb - Vc], t: D, n: Xm });
      // Wire: down Lv to the turn, then Lh toward the front. The elbow takes a whole leg when it fits the bed.
      const zEnd = zb - Vc - L, wz = p.wireZIn * IN, half = CLIP_HALF(p), kOff = KEY_HALF + half + 2, max = Math.min(240, p.maxLen);
      const Lv = zEnd - wz, Lh = p.wireRunIn * IN - (p.box ? 2 : 0), least = ELR + 2 * half + 4, on = p.trough && Lv >= least && Lh >= least;
      const a = Lv > max ? 110 : Lv, b = Lh > max ? 110 : Lh, keyed = on && (Lv > max || a >= ELR + kOff + half + 1);   // a short leg gets a clip instead of a key
      if (p.trough && Lv < least) warn.push(`No room for the wire elbow: set the wire run height to ${((zEnd - least) / IN - 0.05).toFixed(1)}" or less.`);
      if (p.trough && Lh < least) warn.push(`No room for the wire elbow: set the distance to the controller to ${((least + 2) / IN + 0.05).toFixed(1)}" or more.`);
      if (p.box) cradleAt = { o: [W, -(p.wireRunIn * IN + cradleL(p) / 2), wz], t: Fr, n: Xm };
      run('Right wall', [xR, 0, zb - Vc], D, Xm, L, true, keyed, false, false, true);
      if (on) {
        const g = p.jointGap / 2, za = wz + a, kb = Lh > max;
        if (keyed) keys.push({ o: [xR, 0, zEnd], t: D, n: Xm });
        if (Lv > max) { run('Wire trough', [xR, 0, zEnd], D, Xm, Lv - a, true, true, true); keys.push({ o: [xR, 0, za], t: D, n: Xm }); }
        elbowAt = { o: [xR, 0, za - g], t: D, n: Xm, arg: { a: a - g, b: b - g, ka: keyed, kb } };
        const c1 = ((keyed ? kOff : half + 3) + a - ELR - half - 1) / 2, c2 = (ELR + half + 1 + b - (kb ? kOff : half + 3)) / 2;
        clips.push({ run: 'Wire elbow', o: [xR, 0, za - c1], t: D, n: Xm }, { run: 'Wire elbow', o: [xR, -c2, wz], t: Fr, n: Xm });
        if (kb) { keys.push({ o: [xR, -b, wz], t: Fr, n: Xm }); run('Wire trough', [xR, -b, wz], Fr, Xm, Lh - b, true, false, true); }
        if (p.wireD > wireW(p)) warn.push(`The wire is wider than the ${wireW(p).toFixed(1)} mm trough.`);
      }
    }
    const legDrop = L => tb + Vc + L;
    const need = fixed + legs.l + legs.r;
    if (need > p.stripL + 0.5) warn.push(`Run needs ${(need / IN).toFixed(1)}" of strip; you have ${(p.stripL / IN).toFixed(1)}".`);
    if (Math.max(legDrop(legs.l), legDrop(legs.r)) > Zs) warn.push('A leg runs past the floor.');
    const spare = p.stripL - need;
    const cutAt = spare > 1 ? Math.floor((need + 0.01) / p.cutPitch) * p.cutPitch : null;
    return {
      pcs, endCaps, cradleAt, elbowAt, troughs, tSizes: [...tSizes.values()], clips, keys, corners, strip, warn, need, spare, cutAt, T, W, Zs,
      sizes: [...sizes.values()], legs, legDrop: { l: p.left ? legDrop(legs.l) : 0, r: p.right ? legDrop(legs.r) : 0 }, shelf,
    };
  }

  // Everything to print, with quantities.
  function bom(p, lay) {
    const out = lay.sizes.map(s => ({ kind: 'straight', arg: { L: s.L, ends: s.ends }, qty: s.qty, file: `${s.ends ? 'end-' : ''}straight-${s.L.toFixed(1)}mm`, name: `${s.ends ? 'End straight' : 'Straight'} ${s.L.toFixed(1)} mm`, note: s.runs.join(', ') + (s.ends ? ', relieved for the end cap' : '') }));
    for (const s of lay.tSizes) for (const [kind, name, note] of [['trough', 'Wire trough', 'wire run'], ['cap', 'Trough cover', 'end-cap profile, prints face down']]) out.push({ kind, arg: { L: s.L }, qty: s.qty, file: `${kind === 'cap' ? 'trough-cover' : 'wire-trough'}-${s.L.toFixed(1)}mm`, name: `${name} ${s.L.toFixed(1)} mm`, note });
    if (lay.elbowAt) {
      const e = lay.elbowAt.arg, sz = `${e.a.toFixed(0)}x${e.b.toFixed(0)}mm`;
      out.push({ kind: 'elbow', arg: e, qty: 1, file: `wire-elbow-${sz}`, name: `Wire elbow ${e.a.toFixed(0)} x ${e.b.toFixed(0)} mm`, note: 'flat 90°, down then toward the front' },
        { kind: 'elbowCap', arg: e, qty: 1, file: `elbow-cover-${sz}`, name: `Elbow cover ${e.a.toFixed(0)} x ${e.b.toFixed(0)} mm`, note: 'prints face down' });
    }
    if (lay.cradleAt) out.push({ kind: 'cradle', arg: {}, qty: 1, file: 'controller-cradle', name: 'Controller cradle', note: 'two #6 flat heads' });
    if (lay.corners.length) out.push({ kind: 'corner', arg: {}, qty: lay.corners.length, file: 'inside-corner', name: lay.T > 0 ? 'Inside corner with cleat jog' : 'Inside corner', note: `R${p.bendR} at the strip back${lay.T > 0 ? `, jog R${p.jogR}` : ''}, same part both sides` });
    if (lay.keys.length) out.push({ kind: 'key', arg: {}, qty: lay.keys.length, file: 'splice-key', name: 'Splice key', note: 'one per joint' });
    if (lay.clips.length) out.push({ kind: 'clip', arg: {}, qty: lay.clips.length, file: 'mount-clip', name: 'Mount clip', note: '#6 flat head each' });
    return out;
  }

  root.LightBar = { IN, DEFAULTS, END, TAN, KEY_HALF, CLIP_HALF, BUILD, chW, chH, cornerE, cornerV, cornerPath, jog, ELR, cornerStrip, stackH, troughInner, troughH, troughX, wireW, capStrain, TW, troughProf, capProf, both, reliefL, reliefZ, cradleL, BX, keyPlate, holeYs, part, layout, bom };
})(typeof window !== 'undefined' ? window : globalThis);
