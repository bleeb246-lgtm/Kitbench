// Geometry checks for the LED channel. Run: npm i manifold-3d@3.4.1 && node tests/lightbar.mjs
import Module from 'manifold-3d';
import { readFileSync } from 'node:fs';
for (const f of ['src/geom.js', 'src/lightbar/geom.js']) (0, eval)(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const M = await Module(); M.setup();
const G = globalThis.LightBar, K = o => o;
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const near = (a, b, e = 0.05) => Math.abs(a - b) < e;
const vol = (a, b) => a.intersect(b).volume();

for (const [tag, over] of [['default', {}], ['thin strip', { stripW: 10, stripT: 3, bendR: 25, lipH: 1.5, ecW: 12.5, ecT: 4.5 }], ['wide strip', { stripW: 16, stripT: 8, bendR: 60, ecW: 18.5, ecT: 9.5 }]]) {
  const p = { ...G.DEFAULTS, ...over };
  for (const [k, a] of [['straight', { L: 239.6 }], ['straight', { L: 60 }], ['straight', { L: 203, ends: 1 }], ['cradle'], ['corner'], ['key'], ['clip'], ['elbow', { a: 134, b: 176, ka: true, kb: true }], ['elbowCap', { a: 134, b: 176 }], ['trough', { L: 180 }], ['cap', { L: 180 }]]) {
    const r = G.part(M, p, k, a), bb = r.box;
    ok(r.ok && r.pieces === 1 && r.volume > 0 && near(bb.min[2], 0, 1e-3), `${tag}: ${k} ${a ? JSON.stringify(a) : ''} one solid on the bed, ${(r.volume / 1000).toFixed(1)} cc, ${[0, 1, 2].map(i => (bb.max[i] - bb.min[i]).toFixed(1)).join(' x ')}`);
  }
  const L = 239.6, ch = G.BUILD.straight(M, K, p, { L }), tb = p.clipBase;
  const clip = G.BUILD.clip(M, K, p).translate([0, 90, -tb]);
  ok(vol(ch, clip) < 1e-3, `${tag}: clip clears seated channel`);
  const lift = vol(ch.translate([0, 0, 1.0]), clip);
  ok(lift > 0.1, `${tag}: hooks catch a channel pulled 1 mm off (${lift.toFixed(2)} mm3)`);
  const strip = M.Manifold.cube([p.stripW, L, p.stripT]).translate([-p.stripW / 2, 0, p.floor]);
  ok(vol(strip, ch) < 1e-3 && vol(strip, clip) < 1e-3, `${tag}: strip clears channel and hooks`);
  const key = G.BUILD.key(M, K, p).translate([0, -p.jointGap / 2, -G.keyPlate(p)]);
  const other = ch.translate([0, -L - p.jointGap, 0]);
  ok(vol(key, ch) < 1e-3 && vol(key, other) < 1e-3 && vol(key, strip) < 1e-3, `${tag}: key drops into both channels, stays under the strip`);
  ok(G.keyPlate(p) < tb, `${tag}: key is thinner than the clip gap`);
  // wire trough: shares the clip and key; cap flipped into place
  const tr = G.BUILD.trough(M, K, p, { L }), H = G.troughH(p);
  const seat = dz => G.BUILD.cap(M, K, p, { L }).transform([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, H + dz, 1]);
  ok(vol(tr, clip) < 1e-3 && vol(seat(0), clip) < 1e-3, `${tag}: clip clears the trough and seated cap`);
  ok(vol(tr.translate([0, 0, 1]), clip) > 0.1, `${tag}: hooks catch the trough`);
  ok(vol(tr, key) < 1e-3, `${tag}: key fits the trough`);
  ok(vol(seat(0), tr) < 1e-3 && vol(seat(0.6), tr) > 0.1, `${tag}: cap seats free and its bumps catch at 0.6 mm lift`);
  const wd = Math.min(p.wireD, G.wireW(p)), wire = M.Manifold.cylinder(L, wd / 2, wd / 2, 48).rotate([-90, 0, 0]).translate([0, 0, p.floor + wd / 2]);
  ok(vol(wire, tr) + vol(wire, seat(0)) < 0.05, `${tag}: ${wd} mm wire fits, ${G.wireW(p).toFixed(1)} x ${G.troughInner(p).toFixed(1)} clear, stack ${(H + tb).toFixed(1)}`);
  // lit end: the light's end cap drops in proud front and back, and a key still fits under it
  const es = G.BUILD.straight(M, K, p, { L, ends: 1 }), ec = G.BUILD.endCap(M, K, p).translate([0, L - p.ecL, p.floor - (p.ecT - p.stripT) / 2]);
  ok(vol(ec, es) < 1e-3, `${tag}: end cap clears the relieved end, floor left ${G.reliefZ(p).toFixed(2)}`);
  const ek = G.BUILD.key(M, K, p).translate([0, L + p.jointGap / 2, -G.keyPlate(p)]);
  ok(vol(ek, es) < 1e-3 && vol(ek, ec) < 1e-3, `${tag}: key fits a relieved end, clear of the end cap`);
  const cr = G.BUILD.cradle(M, K, p), bx = G.BUILD.ctrlBox(M, K, p).translate([0, 0, p.floor]);
  ok(vol(cr, bx) < 1e-3 && vol(cr, bx.translate([0, 0, 2])) > 0.1, `${tag}: controller seats in the cradle and the hooks hold it`);
  ok(G.capStrain(p) < 0.016, `${tag}: cap leg strain ${(G.capStrain(p) * 100).toFixed(2)} %`);
  // corner: key into its entry tangent; strip band through the bend
  const c = G.BUILD.corner(M, K, p), W = G.chW(p);
  // channel (x,y,z) -> corner frame (y, z, x+W/2)
  const toC = m => m.transform([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, W / 2, 1]);
  ok(vol(toC(key), c) < 1e-3, `${tag}: key fits the corner tangent`);
  const E = G.cornerE(p), Rb = p.bendR + p.floor, ring = (r0, r1) => M.Manifold.cylinder(p.stripW, r1, r1, 256).subtract(M.Manifold.cylinder(p.stripW, r0, r0, 256));
  // the wall end, with its key; channel (x,y,z) with y down the wall, z off it -> corner frame
  const V = G.cornerV(p), Tj = p.cleatTIn * 25.4, toW = m => m.transform([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, E + Tj, V, W / 2, 1]);
  const kw = toW(G.BUILD.key(M, K, p).translate([0, p.jointGap / 2, -G.keyPlate(p)]));
  ok(vol(kw, c) < 1e-3, `${tag}: key fits the corner's wall end`);
  // cleat: face clipBase behind the upper leg, bottom edge cleatH below the shelf; wall behind it
  const cleat = M.Manifold.cube([Tj, p.cleatHIn * 25.4, 99]).translate([E + p.clipBase, -p.clipBase, -20]), wall = M.Manifold.cube([20, 400, 99]).translate([E + p.clipBase + Tj, -50, -20]);
  ok(vol(c, cleat) < 1e-3 && vol(c.translate([2, 0, 0]), cleat) < 1e-3 && vol(c, wall) < 1e-3 && vol(kw, cleat) + vol(kw, wall) < 1e-3, `${tag}: corner and its key clear the cleat (2 mm to spare) and the wall`);
  const pts = G.cornerPath(p), at = d => pts.map(q => [q.x + q.nx * d, q.y + q.ny * d]);
  const band = new M.CrossSection([at(p.floor + .05).concat(at(p.floor + p.stripT).reverse())], 'NonZero').extrude(p.stripW).translate([0, 0, (W - p.stripW) / 2]);
  ok(vol(band, c) < 0.05, `${tag}: strip follows the jog clear of the lips`);
  let rm = 1e9, kink = 0; pts.forEach((q, i) => { const b = pts[i - 1]; if (!b) return; const da = Math.acos(Math.min(1, q.nx * b.nx + q.ny * b.ny)); kink = Math.max(kink, da); if (da > 1e-6) rm = Math.min(rm, (q.s - b.s) / da); });
  ok(near(rm, Math.min(p.bendR, p.jogR), .5) && kink < .06, `${tag}: tightest strip bend R${rm.toFixed(1)}, corner ${(bb0 => [0, 1].map(i => (bb0.max[i] - bb0.min[i]).toFixed(0)).join(' x '))(c.boundingBox())} mm`);
  // elbow: cover seats, clips clear both legs, wire makes the turn
  const ea = { a: 134, b: 176, ka: true, kb: true }, el = G.BUILD.elbow(M, K, p, ea), lid = dz => G.BUILD.elbowCap(M, K, p, ea).transform([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, H + dz, 1]);
  ok(vol(el, lid(0)) < 0.05 && vol(el, lid(0.6)) > 0.1, `${tag}: elbow cover seats free and snaps (${vol(el, lid(0)).toFixed(3)} mm3)`);
  const c0 = G.BUILD.clip(M, K, p).translate([0, 0, -tb]), ca = c0.translate([0, 134 - G.ELR - G.CLIP_HALF(p) - 1, 0]), cb = c0.rotate([0, 0, 90]).translate([-(G.ELR + G.CLIP_HALF(p) + 1), 134, 0]);
  ok([ca, cb].every(q => vol(q, el) < 0.05 && vol(q, lid(0)) < 0.05) && vol(ca, cb) < 1e-3 && vol(cb, el.translate([0, 0, 1])) > .1, `${tag}: clips clear and catch both elbow legs right up to the bend`);
  const ek2 = G.BUILD.key(M, K, p).translate([0, 0, -G.keyPlate(p)]), g2 = p.jointGap / 2;
  ok(vol(ek2.translate([0, -g2, 0]), el) < 1e-3 && vol(ek2.rotate([0, 0, 90]).translate([-176 - g2, 134, 0]), el) < 1e-3, `${tag}: keys fit both elbow ends`);
  const bent = ring(p.bendR - p.stripT, p.bendR - 0.05).intersect(M.Manifold.cube([200, 200, 99]).translate([0, -200, 0])).translate([G.TAN, Rb, (W - p.stripW) / 2]);
  ok(vol(bent, c) < 0.05, `${tag}: bent strip clears the corner lips`);
  const bb = c.boundingBox(); ok(near(bb.max[0], E + Tj) && near(bb.max[1], V), `${tag}: corner legs ${E.toFixed(1)}, ${V.toFixed(1)}`);
  const strain = 1.5 * p.armT * (p.hook - p.clipGap) / (p.armL - 3) ** 2;
  ok(strain < 0.015, `${tag}: clip arm strain ${(strain * 100).toFixed(2)} % < 1.5 %`);
}

const sum = (p, l) => l.pcs.reduce((a, q) => a + q.L + p.jointGap, 0) + l.corners.length * G.cornerStrip(p);
for (const [tag, over] of [['closet', {}], ['no cleat', { cleatTIn: 0 }], ['thick cleat', { cleatTIn: 1.5, jogR: 60 }], ['L', { right: false }], ['shelf only', { left: false, right: false }], ['no box', { box: false }], ['no trough', { trough: false }], ['low wire', { wireZIn: 12 }], ['far box', { wireRunIn: 20 }], ['manual', { autoLegs: false, legLIn: 20, legRIn: 14 }]]) {
  const p = { ...G.DEFAULTS, ...over }, l = G.layout(p);
  ok(near(sum(p, l), l.need), `${tag}: pieces add up to the strip path (${l.need.toFixed(1)} mm)`);
  const joints = l.pcs.length + l.troughs.length + l.corners.length + (l.elbowAt ? 1 : 0) - 1;
  const butt = l.elbowAt && !l.elbowAt.arg.ka ? 1 : 0;
  ok(l.keys.length === joints - butt, `${tag}: ${joints} joints, ${l.keys.length} keys, ${butt} butt`);
  ok(l.troughs.every(q => l.clips.some(c => c.run === 'Wire trough' && Math.hypot(...[0, 1, 2].map(i => c.o[i] - q.o[i] - q.t[i] * q.L / 2)) < q.L / 2)), `${tag}: every trough piece has a clip`);
  ok(l.pcs.every(q => q.L <= p.maxLen), `${tag}: every piece fits the bed`);
  if (p.right) {                                    // wire path closes from the strip end to the cradle
    const e = l.elbowAt, up = l.troughs.filter(q => q.t[2]), fw = l.troughs.filter(q => q.t[1]), g = p.jointGap, sum1 = a => a.reduce((s, q) => s + q.L + g, 0);
    const zEnd = l.Zs - l.legDrop.r;
    if (e) ok(near(zEnd - sum1(up) - g / 2 - e.arg.a, p.wireZIn * 25.4) && near(e.arg.b + g / 2 + sum1(fw) + (p.box ? 2 : 0), p.wireRunIn * 25.4), `${tag}: wire run closes, elbow ${e.arg.a.toFixed(0)} x ${e.arg.b.toFixed(0)}`);
    ok(!!e === p.trough && !!l.cradleAt === p.box && !l.warn.length, `${tag}: no warnings ${l.warn}`);
  }
  console.log('     ', G.bom(p, l).map(b => `${b.qty}x ${b.name}`).join(', '), '| drop', (l.legDrop.l / 25.4).toFixed(1), (l.legDrop.r / 25.4).toFixed(1), '| cut', l.cutAt, l.warn.join(' / '));
}
ok(G.layout({ ...G.DEFAULTS, cleatTIn: 1.5 }).warn.some(w => /256 mm bed/.test(w)), 'an oversize corner is flagged');
const l = G.layout(G.DEFAULTS), p = G.DEFAULTS;
// across the closet: clip + corner + shelf pieces + corner + clip = wall to wall
ok(near(l.shelf + 2 * G.cornerE(p) + 2 * p.clipBase, (64.2 - 2 * p.cleatTIn) * 25.4), 'shelf run closes wall to wall at 64.2 in, less cleats');
console.log(fail ? `${fail} FAILED` : 'all passed'); process.exit(fail ? 1 : 0);
