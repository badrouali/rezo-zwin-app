const test = require('node:test'), a = require('node:assert/strict'), M = require('../www/engine.js');
function rng(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// Un marcheur suit la flèche. Bruit sur la mesure, retard de mesure, boussole faussée, pas mal estimés.
function run(seed, { noise, lag, bias, perStep }) {
  const r = rng(seed), g = () => (r() + r() + r() + r() - 2) * 1.0, src = { x: 7 * (r() * 2 - 1), y: 7 * (r() * 2 - 1) };
  const real = { x: 0, y: 0 }, t = M.newTrail(), hist = []; let h = r() * 360, len = 0.55 + r() * 0.2, idle = 0;
  const score = (p) => Math.max(0, 95 - 8 * Math.hypot(p.x - src.x, p.y - src.y));
  const start = Math.hypot(src.x, src.y); let steps = 0, flips = 0, prev = null;
  for (; steps < 140; steps++) {
    const o = M.guide(t);
    if (o.state === 'ici' && ++idle > 2) break;
    if (o.state !== 'ici') idle = 0;
    if (o.state === 'explorer') { if (steps % 5 === 4) h += 90; }
    else if (o.bearing !== undefined) { if (prev !== null && Math.abs(M.turn(o.bearing, prev)) > 130) flips++; h = prev = o.bearing; }
    if (o.state !== 'ici') {
      const e = h + g() * 12, rad = ((e + bias) * Math.PI) / 180;
      real.x += Math.sin(rad) * len; real.y += Math.cos(rad) * len; M.walk(t, e);
    }
    for (let k = 0; k < perStep; k++) { hist.push([{ ...real }, t.x, t.y]); const p = hist[Math.max(0, hist.length - 1 - lag)]; M.note(t, M.clamp(score(p[0]) + g() * noise, 0, 100)); }
  }
  return { start, end: Math.hypot(real.x - src.x, real.y - src.y), steps, flips, fini: steps < 140 };
}
function many(o) {
  const l = Array.from({ length: 300 }, (_, i) => run(i + 1, o)), e = l.map((x) => x.end).sort((p, q) => p - q);
  return { mediane: +e[150].toFixed(1), p90: +e[270].toFixed(1), depart: +(l.reduce((s, x) => s + x.start, 0) / 300).toFixed(1), finis: l.filter((x) => x.fini).length / 3, demiTours: +(l.reduce((s, x) => s + x.flips, 0) / 300).toFixed(1), pas: Math.round(l.reduce((s, x) => s + x.steps, 0) / 300) };
}
test('Android : la flèche mène près de la source', () => { const m = many({ noise: 4, lag: 1, bias: 15, perStep: 2 }); console.log('Android', m); a.ok(m.mediane < 2.5 && m.p90 < 3.5 && m.demiTours < 4 && m.finis > 95); });
test('iPhone : mesure plus bruitée et en retard', () => { const m = many({ noise: 9, lag: 3, bias: 15, perStep: 3 }); console.log('iPhone', m); a.ok(m.mediane < 2.5 && m.p90 < 4.5 && m.demiTours < 4 && m.finis > 95); });
test('angles et consignes', () => {
  a.equal(M.turn(10, 350), 20); a.equal(M.turn(350, 10), -20); a.equal(M.order(0), 'Tout droit'); a.equal(M.order(90), 'À droite'); a.equal(M.order(-90), 'À gauche'); a.equal(M.order(179), 'Demi-tour');
});
test('compteur de pas', () => {
  const r = rng(3), count = (f, s) => { const st = M.stepper(); let n = 0; for (let i = 0; i < s * 60; i++) if (st(f(i / 60), (i * 1000) / 60)) n++; return n; };
  const w = count((t) => 9.81 + 2.8 * Math.sin(2 * Math.PI * 1.8 * t) + (r() - 0.5), 20); a.ok(Math.abs(w - 36) <= 2, 'pas: ' + w);
  a.equal(count(() => 9.81 + (r() - 0.5) * 0.6, 20), 0);
});
