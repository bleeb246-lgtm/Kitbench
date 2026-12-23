// Arrange the default light bar on 256 mm plates. Run: node tools/plates.mjs <outdir>
// Writes one 3MF per plate plus a top-view SVG, and fails if parts crowd each other, leave the bed or miss the print list.
import Module from 'manifold-3d';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
for (const f of ['src/geom.js', 'src/lightbar/geom.js']) (0, eval)(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const M = await Module(); M.setup();
const G = globalThis.LightBar, T = globalThis.TrayGeom, K = o => o, p = G.DEFAULTS, out = process.argv[2] || 'plates';
const BED = 256, EDGE = 5, GAP = 6, NOGO = [18, 28];     // NOGO: the P1S front-left cutter/wipe corner
const bom = G.bom(p, G.layout(p)), item = (kind, f = () => true) => bom.find(b => b.kind === kind && f(b));
const end = item('straight', b => b.arg.ends), leg = item('straight', b => !b.arg.ends && b.note.includes('wall')), shelf = item('straight', b => b.note === 'Shelf');
const [corner, elbow, cover, cradle, key, clip] = ['corner', 'elbow', 'elbowCap', 'cradle', 'key', 'clip'].map(k => item(k));
const made = new Map(), solid = b => { if (!made.has(b)) made.set(b, G.BUILD[b.kind](M, K, p, b.arg)); return made.get(b); };

const plates = [];
const plate = name => { const q = { name, parts: [] }; plates.push(q); return q; };
// box: put the bounding box's low corner at x, y. ref: turn about a point of the part, then put that point at x, y.
const box = (q, b, x, y, r = 0) => { const s = solid(b).rotate([0, 0, r]), m = s.boundingBox().min; q.parts.push({ b, r, d: [x - m[0], y - m[1]] }); };
const ref = (q, b, c, x, y, r) => { const a = r * Math.PI / 180; q.parts.push({ b, r, d: [x - c[0] * Math.cos(a) + c[1] * Math.sin(a), y - c[0] * Math.sin(a) - c[1] * Math.cos(a)] }); };

// Test plate: short pieces plus one real corner, key and clip. Extra to the print list.
const bit = (kind, arg, name) => ({ kind, arg, name }), short = bit('straight', { L: 100, ends: 1 }, 'Test end straight 100 mm');
const t0 = plate('0 - TEST'); t0.extra = true;
box(t0, corner, 40, 47); box(t0, short, 46, 82); box(t0, short, 70, 82);
box(t0, bit('trough', { L: 100 }, 'Test trough 100 mm'), 94, 82); box(t0, bit('cap', { L: 100 }, 'Test cover 100 mm'), 160, 82);
box(t0, key, 184, 82); box(t0, clip, 205, 82);
const s = plate('1 - straights'), row = [...Array(shelf.qty).fill(shelf), ...Array(leg.qty - 1).fill(leg), ...Array(end.qty - 1).fill(end)];
const w = G.chW(p), pitch = (BED - EDGE - 19 - w) / (row.length - 1);
row.forEach((b, i) => box(s, b, 19 + i * pitch, (BED - b.arg.L) / 2));
const e = plate('2 - wire elbow, cover, corner'), X = 236, Y = 238;
ref(e, elbow, [0, elbow.arg.a], X, Y, 0); ref(e, cover, [0, cover.arg.a], X - 24, Y - 24, -90); ref(e, corner, [G.cornerE(p), 0], X - 41, Y - 54, 90);
const a = plate('3 - corner, legs, cradle');
box(a, end, 24, 36); box(a, leg, 49, 36); box(a, corner, 74, 47); box(a, cradle, 80, 80);
box(a, key, 196, 47); box(a, key, 217, 47); box(a, clip, 192, 150); box(a, clip, 220, 150);
const h = plate('4 - keys and clips');
for (let i = 0; i < key.qty - 2; i++) box(h, key, 24 + i * 19, 150);
for (let i = 0; i < clip.qty - 2; i++) box(h, clip, 24 + (i % 6) * 34, 40 + Math.floor(i / 6) * 50);

let bad = 0; const fail = m => { console.log('FAIL ' + m); bad++; };
for (const b of bom) { const n = plates.filter(q => !q.extra).flatMap(q => q.parts).filter(q => q.b === b).length; if (n !== b.qty) fail(`${b.name}: ${n} placed, ${b.qty} needed`); }
mkdirSync(out, { recursive: true });
const enc = new TextEncoder(), svg = [];
for (const q of plates) {
  const put = q.parts.map(t => solid(t.b).rotate([0, 0, t.r]).translate([...t.d, 0]));
  let near = 99;
  put.forEach((m, i) => {
    const { min, max } = m.boundingBox();
    if (Math.min(min[0], min[1]) < EDGE - .01 || Math.max(max[0], max[1]) > BED - EDGE + .01 || Math.abs(min[2]) > 1e-3) fail(`${q.name}: ${q.parts[i].b.name} off the bed`);
    if (m.intersect(M.Manifold.cube([...NOGO, 99])).volume() > 0) fail(`${q.name}: ${q.parts[i].b.name} in the front-left keep-out`);
    for (let j = 0; j < i; j++) near = Math.min(near, m.minGap(put[j], 30));
  });
  if (near < GAP) fail(`${q.name}: parts ${near.toFixed(1)} mm apart`);
  const kinds = [...new Set(q.parts.map(t => t.b))];
  const objs = kinds.map((b, i) => {
    const { pos, idx } = T.meshArrays(solid(b)), v = [], t = [];
    for (let k = 0; k < pos.length; k += 3) v.push(`<vertex x="${+pos[k].toFixed(5)}" y="${+pos[k + 1].toFixed(5)}" z="${+pos[k + 2].toFixed(5)}"/>`);
    for (let k = 0; k < idx.length; k += 3) t.push(`<triangle v1="${idx[k]}" v2="${idx[k + 1]}" v3="${idx[k + 2]}"/>`);
    return `<object id="${i + 1}" name="${b.name}" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`;
  });
  const items = q.parts.map(t => { const c = Math.cos(t.r * Math.PI / 180), n = Math.sin(t.r * Math.PI / 180), f = u => +u.toFixed(5); return `<item objectid="${kinds.indexOf(t.b) + 1}" transform="${[c, n, 0, -n, c, 0, 0, 0, 1, ...t.d, 0].map(f).join(' ')}"/>`; });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objs.join('')}</resources><build>${items.join('')}</build></model>`;
  const ct = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const rel = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  writeFileSync(`${out}/Plate ${q.name}.3mf`, T.zipStore([['[Content_Types].xml', ct], ['_rels/.rels', rel], ['3D/3dmodel.model', xml]].map(([name, d]) => ({ name, data: enc.encode(d) }))));
  const paths = put.map(m => `<path fill-rule="evenodd" d="${m.project().toPolygons().map(r => 'M' + r.map(([x, y]) => `${x.toFixed(2)} ${(BED - y).toFixed(2)}`).join('L') + 'Z').join('')}"/>`).join('');
  svg.push(`<g transform="translate(${(svg.length % 3) * 286 + 15} ${Math.floor(svg.length / 3) * 300 + 25})"><text y="-7" font-size="12" font-family="sans-serif">Plate ${q.name}</text><rect width="256" height="256" fill="#2b323a"/><rect y="228" width="18" height="28" fill="#5a3a3a"/><g fill="#f4f4f1">${paths}</g></g>`);
  console.log(`Plate ${q.name}: ${q.parts.length} parts, closest ${near.toFixed(1)} mm, ${(put.reduce((n, m) => n + m.volume(), 0) / 1000 * 1.24).toFixed(0)} g solid`);
}
writeFileSync(`${out}/plates.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 858 605" width="1716" height="1210"><rect width="858" height="605" fill="#fff"/>${svg.join('')}</svg>`);
process.exit(bad ? 1 : 0);
