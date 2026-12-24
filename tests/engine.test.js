const test = require('node:test'), a = require('node:assert/strict'), M = require('../www/engine.js');
const base = { med: 40, jitter: 3, mbps: 50 };
test('à côté de la box = bon', () => a.equal(M.level(M.netScore(M.summarize([40, 42, 41, 43, 40]), base)), 'bon'));
test('box lente : la référence reste bonne', () => a.equal(M.level(M.netScore(M.summarize([240, 243, 241, 242]), { med: 240, jitter: 3 })), 'bon'));
test('loin = faible', () => a.equal(M.level(M.netScore(M.summarize([300, 180, null, 420, 260]), base)), 'faible'));
test('aucune réponse = 0', () => a.equal(M.netScore(M.summarize([null, null, null]), base), 0));
test('la note baisse quand le temps de réponse monte', () => {
  let p = 101; for (const ms of [40, 60, 90, 150, 300, 600]) { const s = M.netScore(M.summarize([ms, ms, ms]), base); a.ok(s <= p); p = s; }
});
test('signal dBm', () => { a.equal(M.signalScore(-45), 100); a.equal(M.signalScore(-95), 0); a.equal(M.signalScore(-70), 50); });
test('beau signal mais internet coupé : pas bon', () => a.notEqual(M.level(M.combine({ signal: 100, net: 0 })), 'bon'));
test('estimation : exacte sur le marqueur, entre les deux ailleurs', () => {
  const m = [{ x: 0, y: 0, score: 100 }, { x: 1, y: 0, score: 0 }];
  a.ok(M.estimate(m, 0, 0).score > 99); a.ok(Math.abs(M.estimate(m, 0.5, 0).score - 50) < 0.01); a.equal(M.estimate([], 0, 0), null);
});
const mk = (room, score, x, y) => ({ room, score, x, y }), txt = (l) => l.map((o) => o.t).join('|');
test('conseils', () => {
  a.match(txt(M.advice([], { x: 0.5, y: 0.5 }, base)), /encore 3 endroits/);
  a.match(txt(M.advice([mk('A', 90, 0.4, 0.5), mk('B', 80, 0.5, 0.4), mk('C', 75, 0.6, 0.6)], { x: 0.5, y: 0.5 }, base)), /Rien à changer/);
  const coin = txt(M.advice([mk('Salon', 90, 0.1, 0.1), mk('Cuisine', 60, 0.5, 0.5), mk('Chambre', 20, 0.9, 0.9)], { x: 0.1, y: 0.1 }, base));
  a.match(coin, /plus près de : Cuisine/); a.doesNotMatch(coin, /répéteur/);
  a.match(txt(M.advice([mk('Salon', 90, 0.4, 0.5), mk('Cuisine', 80, 0.2, 0.5), mk('Chambre', 20, 0.9, 0.5)], { x: 0.5, y: 0.5 }, base)), /répéteur.*Salon/);
  a.match(txt(M.advice([mk('Salon', 90, 0.4, 0.5), mk('WC', 20, 0.55, 0.5), mk('Chambre', 80, 0.6, 0.6)], { x: 0.5, y: 0.5 }, base)), /bloque vers : WC/);
  a.match(txt(M.advice([], { x: 0, y: 0 }, { med: 400, mbps: 2 })), /déjà lente/);
});
test('signal mobile', () => {
  a.equal(M.mobileSignal({ rsrp: -75, sinr: 25 }), 100); a.equal(M.mobileSignal({ rsrp: -125, sinr: -8 }), 0);
  a.ok(M.mobileSignal({ rsrp: -90, sinr: 0 }) < M.mobileSignal({ rsrp: -90, sinr: 20 }));
  a.equal(M.mobileSignal({ level: 4 }), 100); a.equal(M.mobileSignal({}), null);
});
test('où poser la box', () => {
  a.match(txt(M.placeAdvice([mk('Salon', 80, 0, 0)])), /encore 2 endroits/);
  const l = M.placeAdvice([mk('Salon', 50, 0, 0), mk('Fenêtre', 88, 0, 0), mk('Terrasse', 84, 0, 0)]);
  a.match(l[0].t, /Pose la box ici : Fenêtre/); a.match(txt(l), /Terrasse se vaut/);
  a.match(txt(M.placeAdvice([mk('A', 10, 0, 0), mk('B', 30, 0, 0), mk('C', 5, 0, 0)])), /faible partout/);
});
