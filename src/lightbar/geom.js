// LED channel geometry and run layout. Pure functions over a Manifold wasm instance. Units: mm.
// Straight-part frame: X across the strip, Y along the run, Z out from the mounting surface.
// The channel back is Z=0 in its own frame; clips and keys sit behind it.
(function (root) {
  'use strict';
  const IN = 25.4;

  const DEFAULTS = {
    // strip (published figures, second-hand: replace with caliper numbers)
    stripW: 12.6, stripT: 6.8, stripL: 2987, cutPitch: 100, bendR: 40,
    // channel
    clr: 0.4, lipT: 1.6, lipH: 2.5, floor: 2.4, holeD: 8, holePitch: 25,
    // printing
    maxLen: 240, jointGap: 0.3, pegClr: 0.15, clipsPer: 1,
    // clip: 3.2 mm base takes a flush #6 flat head
    clipBase: 3.2, clipGap: 0.15, hook: 1.0, armT: 1.6, armL: 16, screwD: 3.9, headD: 7.4,
    // site, inches
    wallIn: 64.2, shelfIn: 67, cleatTIn: 0, cleatHIn: 3.5, legLIn: 27, legRIn: 27, autoLegs: true, left: true, right: true,
    // wire trough below the right leg
    trough: true, troughEndIn: 32.5, wireD: 5, capT: 1.2,
  };
  const END = 12.5, TAN = 50;                       // first hole from an end; corner tangent length
  const KEY_HALF = END + 25 + 6;                    // key reaches just past the second hole
  const CLIP_HALF = p => p.armL + 3;

  const chW = p => p.stripW + 2 * p.clr + 2 * p.lipT;
  const chH = p => p.floor + p.lipH;
  const cornerE = p => TAN + p.bendR + p.floor;     // corner leg, from the end to the other back plane
  const cornerStrip = p => 2 * TAN + Math.PI / 2 * p.bendR;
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

  function straight(M, K, p, L) {
    const w = chW(p) / 2, i = w - p.lipT, h = chH(p), c = 0.4;
    const prof = [[-w, 0], [w, 0], [w, h - c], [w - c, h], [i + c, h], [i, h - c], [i, p.floor], [-i, p.floor], [-i, h - c], [-i - c, h], [-w + c, h], [-w, h - c]];
    const holes = holeYs(L, p.holePitch).map(y => K(K(M.Manifold.cylinder(p.floor + 2, p.holeD / 2, p.holeD / 2, 48)).translate([0, y, -1])));
    return K(prismY(M, K, prof, 0, L).subtract(K(M.Manifold.union(holes))));
  }

  // Inside corner, printed on its side. Frame: enters along +X with its back on Y=0, leaves along +Y.
  // The upper lip is a 45° wedge so it needs no support.
  function corner(M, K, p) {
    const Rb = p.bendR + p.floor, W = chW(p), n = 64, cx = TAN, cy = Rb;
    const line = d => {                             // path offset d off the back
      const r = Rb - d, pts = [[0, d]];
      for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + Math.PI / 2 * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      pts.push([cx + Rb - d, cy + TAN]); return pts;
    };
    const slab = (d, z0, z1) => K(K(K(M.CrossSection.ofPolygons([line(0).concat(line(d).reverse())], 'NonZero')).extrude(z1 - z0)).translate([0, 0, z0]));
    const parts = [slab(p.floor, 0, W), slab(p.floor + p.lipH, 0, p.lipT)];
    const steps = Math.max(1, Math.round(p.lipT / 0.2)), z = W - p.lipT;
    for (let k = 0; k < steps; k++) parts.push(slab(p.floor + Math.min(p.lipH, p.lipT * (k + 1) / steps), z + p.lipT * k / steps, k === steps - 1 ? W : z + p.lipT * (k + 1) / steps + 0.01));
    const cyl = (x, y, ang) => K(K(K(M.Manifold.cylinder(p.floor + 2, p.holeD / 2, p.holeD / 2, 48, true)).rotate([0, 90, ang])).translate([x, y, W / 2]));
    const m = p.floor / 2, cuts = [];
    for (const t of [END, END + 25]) { cuts.push(cyl(t, m, 90)); cuts.push(cyl(cx + Rb - m, cy + TAN - t, 0)); }
    const na = Math.max(1, Math.round(Math.PI / 2 * p.bendR / 25));
    for (let k = 0; k < na; k++) { const a = -90 + 90 * (k + 0.5) / na, r = a * Math.PI / 180; cuts.push(cyl(cx + (Rb - m) * Math.cos(r), cy + (Rb - m) * Math.sin(r), a)); }
    return K(K(M.Manifold.union(parts)).subtract(K(M.Manifold.union(cuts))));
  }

  // Splice key: sits in the clip-height gap behind the channel, four pegs up into the end holes.
  // Centred on the joint at Y=0; plate back at Z=0, channel back at Z=plate.
  const keyPlate = p => p.clipBase - 0.4;
  function key(M, K, p) {
    const t = keyPlate(p), w = Math.min(chW(p) / 2 - 1, p.holeD / 2 + 2.5), r = (p.holeD - p.pegClr) / 2, ph = p.floor - 0.4;
    const parts = [box(M, K, -w, -KEY_HALF, 0, w, KEY_HALF, t)];
    for (const s of [-1, 1]) for (const y of [END, END + 25]) {
      const yy = s * (y + p.jointGap / 2);
      parts.push(K(K(M.Manifold.cylinder(ph - 0.6 + 0.03, r, r, 48)).translate([0, yy, t - 0.01])));
      parts.push(K(K(M.Manifold.cylinder(0.6, r, r - 0.6, 48)).translate([0, yy, t + ph - 0.6])));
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
  // walls standing clear of the clip hooks and a groove near the floor for the cap to snap into.
  const troughInner = p => Math.max(p.stripT - p.capT, p.wireD + 0.6, p.lipH + 3.05, 5);
  const troughH = p => p.floor + troughInner(p) + p.capT;   // back to cap face; flush with the strip when it can be
  const TW = 1.2, LEG = 0.8, BUMP = 0.4, GAP = 0.15;
  const troughX = p => chW(p) / 2 - p.hook - 0.35 - TW;     // half width between the walls
  const wireW = p => 2 * (troughX(p) - GAP - LEG);          // clear width between the cap legs
  const capStrain = p => 1.5 * LEG * (BUMP - GAP) / (troughInner(p) - 1) ** 2;
  function trough(M, K, p, L) {
    const w = chW(p) / 2, x = troughX(p), f = p.floor, h = chH(p), t = f + troughInner(p), g = f + 1;
    const r = [[w, 0], [w, h], [x + TW, h], [x + TW, t], [x, t], [x, g + 0.7], [x + 0.45, g + 0.1], [x + 0.45, g - 0.1], [x, g - 0.7], [x, f]];
    const prof = r.concat(r.map(([a, b]) => [-a, b]).reverse());
    const ys = L >= 60 ? [...new Set([END, END + 25, L - END - 25, L - END])] : [L / 2];
    const holes = ys.map(y => K(K(M.Manifold.cylinder(f + 2, p.holeD / 2, p.holeD / 2, 48)).translate([0, y, -1])));
    return K(prismY(M, K, prof, 0, L).subtract(K(M.Manifold.union(holes))));
  }
  // Cap prints face down: face at Z=0, legs up.
  function cap(M, K, p, L) {
    const w = chW(p) / 2, x = troughX(p) - GAP, t = p.capT, tip = t + troughInner(p) - 0.3, g = t + troughInner(p) - 1, c = 0.4;
    const r = [[w - c, 0], [w, c], [w, t], [x, t], [x, g - 0.5], [x + BUMP, g], [x - 0.15, tip], [x - LEG, tip], [x - LEG, t]];
    return prismY(M, K, r.concat(r.map(([a, b]) => [-a, b]).reverse()), 0, L);
  }

  // Block that packs a clip off the wall below a shelf cleat.
  function spacer(M, K, p, T) {
    const w = chW(p) / 2 + p.clipGap + p.armT, Lc = CLIP_HALF(p);
    return K(box(M, K, -w, -Lc, 0, w, Lc, T).subtract(K(K(M.Manifold.cylinder(T + 2, 2.2, 2.2, 48)).translate([0, 0, -1]))));
  }

  const BUILD = {
    straight: (M, K, p, a) => straight(M, K, p, a.L), trough: (M, K, p, a) => trough(M, K, p, a.L), cap: (M, K, p, a) => cap(M, K, p, a.L), corner, key, clip,
    spacer: (M, K, p, a) => spacer(M, K, p, a.T),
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
    const W = p.wallIn * IN, Zs = p.shelfIn * IN, E = cornerE(p), tb = p.clipBase, T = p.cleatTIn * IN, warn = [];
    const xL = p.left ? T + tb : 0, xR = p.right ? W - T - tb : W, end = 8;
    const sx0 = p.left ? xL + E : end, sx1 = p.right ? xR - E : W - end;
    const shelf = sx1 - sx0, nLeg = (p.left ? 1 : 0) + (p.right ? 1 : 0);
    const fixed = Math.max(0, shelf) + nLeg * cornerStrip(p);
    let legs = { l: 0, r: 0 };
    if (p.autoLegs) { const s = nLeg ? (p.stripL - fixed) / nLeg : 0; legs = { l: p.left ? s : 0, r: p.right ? s : 0 }; }
    else legs = { l: p.left ? p.legLIn * IN - tb - E : 0, r: p.right ? p.legRIn * IN - tb - E : 0 };
    for (const k of ['l', 'r']) if ((k === 'l' ? p.left : p.right) && legs[k] < 0) { warn.push(`${k === 'l' ? 'Left' : 'Right'} leg is shorter than the corner piece (${((tb + E) / IN).toFixed(1)}").`); legs[k] = 0; }
    if (shelf < 0) warn.push('The shelf is too short for two corners at this bend radius.');

    const pcs = [], clips = [], keys = [], corners = [], strip = [], sizes = new Map(), troughs = [], tSizes = new Map();
    // A run: origin, travel t, outward normal n. Channel local X = t × n.
    const add3 = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
    function run(name, o, t, n, L, kA, kB, cleat, wire) {
      if (L < 1) return;
      const count = Math.max(1, Math.ceil((L - 0.01) / p.maxLen)), pitch = L / count, len = pitch - p.jointGap;
      const id = len.toFixed(1), sz = wire ? tSizes : sizes; const s = sz.get(id) || { L: len, qty: 0, runs: [] };
      s.qty += count; if (!s.runs.includes(name)) s.runs.push(name); sz.set(id, s);
      for (let i = 0; i < count; i++) {
        const y0 = i * pitch + p.jointGap / 2, a = i > 0 || kA, b = i < count - 1 || kB;
        (wire ? troughs : pcs).push({ run: name, L: len, o: add3(o, t, y0), t, n });
        if (i > 0) keys.push({ o: add3(o, t, i * pitch), t, n });
        const half = CLIP_HALF(p), lo = y0 + (a ? KEY_HALF + half + 2 : half + 3), hi = y0 + len - (b ? KEY_HALF + half + 2 : half + 3);
        let at = p.clipsPer > 1 && hi - lo >= 2 * half + 4 ? [lo, hi] : hi >= lo ? [(lo + hi) / 2] : [];
        if (!at.length) warn.push(`${name} pieces are too short (${len.toFixed(0)} mm) to fit a clip between keys.`);
        for (let c of at) {
          let S = 0;
          if (cleat) {                              // distance down from the shelf decides cleat or spacer
            const d = q => cleat.dir > 0 ? cleat.off + L - q : cleat.off + q;
            if (Math.abs(d(c) - cleat.H) < half + 1) {  // straddles the cleat edge: slide clear if there is room
              const dn = c - cleat.dir * (cleat.H + half + 1 - d(c)), up = c + cleat.dir * (d(c) - cleat.H + half + 1);
              if (dn >= lo && dn <= hi) c = dn; else if (up >= lo && up <= hi) c = up; else warn.push(`A clip on the ${name.toLowerCase()} lands on the bottom edge of the cleat.`);
            }
            if (d(c) > cleat.H) S = cleat.T;
          }
          clips.push({ run: name, o: add3(o, t, c), t, n, S });
        }
      }
      if (!wire) strip.push({ kind: 'line', o, t, n, L });
    }
    const U = [0, 0, 1], D = [0, 0, -1], X = [1, 0, 0], Xm = [-1, 0, 0], zb = Zs - tb;
    const cl = T > 0 ? { T, H: p.cleatHIn * IN, off: tb + E } : null;
    const cor = (o, t, n) => { corners.push({ o, t, n }); strip.push({ kind: 'arc', o, t, n }); };
    if (p.left) {
      const L = legs.l;
      run('Left wall', [xL, 0, zb - E - L], U, X, L, false, true, cl && { ...cl, dir: 1 });
      if (L >= 1) keys.push({ o: [xL, 0, zb - E], t: U, n: X });
      cor([xL, 0, zb - E], U, X);
      keys.push({ o: [sx0, 0, zb], t: X, n: D });
    }
    if (shelf > 0) run('Shelf', [sx0, 0, zb], X, D, shelf, p.left, p.right, null);
    if (p.right) {
      keys.push({ o: [sx1, 0, zb], t: X, n: D });
      cor([sx1, 0, zb], X, D);
      const L = legs.r;
      if (L >= 1) keys.push({ o: [xR, 0, zb - E], t: D, n: Xm });
      const zEnd = zb - E - L, zT = p.troughEndIn * IN, tl = p.trough ? zEnd - zT : 0, on = tl >= 88;
      if (p.trough && !on) warn.push('No room for a wire trough: it needs 3.5" or more below the right leg.');
      run('Right wall', [xR, 0, zb - E], D, Xm, L, true, on, cl && { ...cl, dir: -1 });
      if (on) {
        keys.push({ o: [xR, 0, zEnd], t: D, n: Xm });
        run('Wire trough', [xR, 0, zEnd], D, Xm, tl, true, false, cl && { ...cl, dir: -1, off: cl.off + L }, true);
        if (p.wireD > wireW(p)) warn.push(`The wire is wider than the ${wireW(p).toFixed(1)} mm trough.`);
      }
    }
    const legDrop = L => tb + E + L;
    const need = fixed + legs.l + legs.r;
    if (need > p.stripL + 0.5) warn.push(`Run needs ${(need / IN).toFixed(1)}" of strip; you have ${(p.stripL / IN).toFixed(1)}".`);
    if (Math.max(legDrop(legs.l), legDrop(legs.r)) > Zs) warn.push('A leg runs past the floor.');
    const spare = p.stripL - need;
    const cutAt = spare > 1 ? Math.floor((need + 0.01) / p.cutPitch) * p.cutPitch : null;
    const tall = clips.filter(c => c.S > 0).length;
    return {
      pcs, troughs, tSizes: [...tSizes.values()], clips, keys, corners, strip, warn, need, spare, cutAt, tall, T, W, Zs,
      sizes: [...sizes.values()], legs, legDrop: { l: p.left ? legDrop(legs.l) : 0, r: p.right ? legDrop(legs.r) : 0 }, shelf,
    };
  }

  // Everything to print, with quantities.
  function bom(p, lay) {
    const out = lay.sizes.map(s => ({ kind: 'straight', arg: { L: s.L }, qty: s.qty, file: `straight-${s.L.toFixed(1)}mm`, name: `Straight ${s.L.toFixed(1)} mm`, note: s.runs.join(', ') }));
    for (const s of lay.tSizes) for (const [kind, name, note] of [['trough', 'Wire trough', 'below the right leg'], ['cap', 'Trough cap', 'prints face down']]) out.push({ kind, arg: { L: s.L }, qty: s.qty, file: `${kind === 'cap' ? 'trough-cap' : 'wire-trough'}-${s.L.toFixed(1)}mm`, name: `${name} ${s.L.toFixed(1)} mm`, note });
    if (lay.corners.length) out.push({ kind: 'corner', arg: {}, qty: lay.corners.length, file: 'inside-corner', name: 'Inside corner', note: `R${p.bendR} at the strip back` });
    if (lay.keys.length) out.push({ kind: 'key', arg: {}, qty: lay.keys.length, file: 'splice-key', name: 'Splice key', note: 'one per joint' });
    if (lay.clips.length) out.push({ kind: 'clip', arg: {}, qty: lay.clips.length, file: 'mount-clip', name: 'Mount clip', note: '#6 flat head each' });
    if (lay.tall) out.push({ kind: 'spacer', arg: { T: lay.T }, qty: lay.tall, file: `spacer-${lay.T.toFixed(1)}mm`, name: `Clip spacer ${lay.T.toFixed(1)} mm`, note: 'below the cleats' });
    return out;
  }

  root.LightBar = { IN, DEFAULTS, END, TAN, KEY_HALF, CLIP_HALF, BUILD, chW, chH, cornerE, cornerStrip, stackH, troughInner, troughH, troughX, wireW, capStrain, TW, keyPlate, holeYs, part, layout, bom };
})(typeof window !== 'undefined' ? window : globalThis);
