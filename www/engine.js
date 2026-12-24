/* Moteur de calcul : aucune dépendance, testé par tests/engine.test.js */
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Interpolation linéaire dans une table [[x, y], ...] triée par x
  function curve(table, x) {
    if (x <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      const [x1, y1] = table[i - 1], [x2, y2] = table[i];
      if (x <= x2) return y1 + ((x - x1) / (x2 - x1)) * (y2 - y1);
    }
    return table[table.length - 1][1];
  }

  function median(list) {
    if (!list.length) return null;
    const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // samples : temps de réponse en ms, ou null si la requête est perdue
  function summarize(samples) {
    const ok = samples.filter((v) => v !== null);
    const gaps = ok.slice(1).map((v, i) => Math.abs(v - ok[i]));
    return {
      n: samples.length,
      loss: samples.length ? (samples.length - ok.length) / samples.length : 0,
      med: median(ok),
      jitter: median(gaps) ?? 0,
    };
  }

  // Note de 0 à 100, relative à la référence prise à côté de la box.
  // Sans ça, une box lente ferait paraître toute la maison mauvaise.
  function netScore(sum, base) {
    if (!sum.n) return null;
    if (sum.med === null) return 0;
    const extra = Math.max(0, sum.med - base.med);
    const shake = Math.max(0, sum.jitter - base.jitter);
    const s = curve([[0, 100], [10, 92], [30, 72], [80, 45], [200, 15], [400, 0]], extra)
      - curve([[5, 0], [30, 15], [120, 35]], shake)
      - sum.loss * 180;
    return clamp(Math.round(s), 0, 100);
  }

  // Force du Wi-Fi en dBm (Android)
  const signalScore = (dbm) =>
    Math.round(curve([[-90, 0], [-80, 20], [-70, 50], [-60, 80], [-50, 100]], dbm));
  // Réseau mobile : niveau de 0 à 4 (Android)
  const cellScore = (lvl) => [0, 30, 55, 80, 100][clamp(lvl, 0, 4)];
  // Débit par rapport à celui mesuré à côté de la box
  const speedScore = (mbps, base) =>
    Math.round(curve([[0, 0], [0.05, 12], [0.2, 45], [0.5, 78], [0.8, 100]], mbps / base));

  function combine({ signal = null, net = null, speed = null }) {
    const parts = [[signal, 0.5], [net, 0.3], [speed, 0.35]].filter(([v]) => v !== null);
    if (!parts.length) return null;
    const w = parts.reduce((t, [, k]) => t + k, 0);
    let s = parts.reduce((t, [v, k]) => t + v * k, 0) / w;
    if (net !== null) s = Math.min(s, net + 45); // un beau signal ne cache pas une connexion morte
    return clamp(Math.round(s), 0, 100);
  }

  /* Réseau mobile : pas de box de référence, donc des notes absolues. */
  const MOBILE_BASE = { med: 45, jitter: 12 };
  // rsrp = puissance reçue (dBm), sinr = netteté du signal (dB), level = barres de 0 à 4
  function mobileSignal({ rsrp = null, sinr = null, level = null }) {
    if (rsrp === null) return level === null ? null : cellScore(level);
    const power = curve([[-120, 0], [-110, 20], [-100, 45], [-90, 72], [-80, 100]], rsrp);
    if (sinr === null) return Math.round(power);
    return Math.round(power * 0.6 + curve([[-5, 0], [0, 25], [10, 65], [20, 100]], sinr) * 0.4);
  }
  const mobileSpeed = (mbps) => Math.round(curve([[0, 0], [2, 20], [5, 40], [15, 65], [40, 90], [80, 100]], mbps));

  const level = (s) => (s === null ? 'attente' : s >= 70 ? 'bon' : s >= 40 ? 'moyen' : 'faible');

  // Estimation de la note entre les marqueurs (moyenne pondérée par la distance)
  function estimate(marks, x, y) {
    let num = 0, den = 0, near = Infinity;
    for (const m of marks) {
      const d = Math.hypot(m.x - x, m.y - y);
      near = Math.min(near, d);
      const w = 1 / (d * d + 0.002);
      num += w * m.score; den += w;
    }
    return den ? { score: num / den, near } : null;
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function advice(marks, box, base) {
    const out = [];
    if (base && (base.med > 300 || (base.mbps !== null && base.mbps < 3)))
      out.push({ t: 'Ta connexion est déjà lente à côté de la box', d: 'Le problème vient sûrement de l’abonnement ou de la box. Vois ça avec ton opérateur avant d’acheter un répéteur.' });
    if (marks.length < 3) {
      const k = 3 - marks.length;
      out.push({ t: `Marque encore ${k} endroit${k > 1 ? 's' : ''}`, d: 'À partir de trois endroits, les conseils ont du sens.' });
      return out;
    }
    const sorted = [...marks].sort((a, b) => b.score - a.score);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    const weak = marks.filter((m) => m.score < 40);
    if (worst.score >= 70) {
      out.push({ t: 'Rien à changer', d: 'Le réseau est bon partout où tu as mesuré.' });
      return out;
    }
    out.push({ t: `Pour les appels vidéo, installe-toi ici : ${best.room}`, d: `C’est ton meilleur endroit. Le plus faible : ${worst.room}.` });

    const centre = {
      x: marks.reduce((t, m) => t + m.x, 0) / marks.length,
      y: marks.reduce((t, m) => t + m.y, 0) / marks.length,
    };
    const offCentre = dist(box, centre) > 0.25;
    if (offCentre) {
      const near = [...marks].sort((a, b) => dist(a, centre) - dist(b, centre))[0];
      out.push({ t: `Essaie la box plus près de : ${near.room}`, d: 'Elle est loin du centre de la maison. Pose-la en hauteur, hors d’un meuble fermé, puis remesure.' });
    }
    if (weak.length) {
      const w = weak.sort((a, b) => a.score - b.score)[0];
      if (dist(w, box) < 0.25)
        out.push({ t: `Quelque chose bloque vers : ${w.room}`, d: 'C’est près de la box et pourtant faible : souvent un mur épais, du métal ou un miroir.' });
      else if (!offCentre) {
        const relay = marks.filter((m) => m.score >= 70).sort((a, b) => dist(a, w) - dist(b, w))[0];
        if (relay) out.push({ t: `Un répéteur aiderait, à placer vers : ${relay.room}`, d: `Le réseau y est encore bon, et c’est le plus proche de ce point faible : ${w.room}.` });
      }
      out.push({ t: 'Teste le Wi-Fi 2,4 GHz dans les coins faibles', d: 'Il est plus lent que le 5 GHz, mais il traverse mieux les murs.' });
    }
    return out;
  }

  // Où poser une box 4G/5G
  function placeAdvice(marks) {
    if (marks.length < 3) {
      const k = 3 - marks.length;
      return [{ t: `Teste encore ${k} endroit${k > 1 ? 's' : ''}`, d: 'Commence par les fenêtres, l’étage et la terrasse : c’est souvent là que le réseau entre le mieux.' }];
    }
    const [best, second] = [...marks].sort((a, b) => b.score - a.score), out = [];
    if (best.score < 40) {
      out.push({ t: 'Le réseau est faible partout', d: `Le moins mauvais : ${best.room}. Avant d’acheter une box, refais le test avec la SIM d’un autre opérateur, ou choisis une box avec prise pour antenne extérieure.` });
    } else {
      out.push({ t: `Pose la box ici : ${best.room}`, d: best.score >= 70 ? 'Le réseau y est bon. Mets-la en hauteur, près d’une prise, loin du métal.' : 'C’est ton meilleur endroit, mais le réseau y reste moyen. Essaie aussi quelques pas plus loin, plus haut ou contre la fenêtre.' });
      if (best.score - second.score <= 8)
        out.push({ t: `${second.room} se vaut presque`, d: 'Entre les deux, prends le plus central : le Wi-Fi de la box couvrira mieux la maison.' });
    }
    out.push({ t: 'Ce résultat vaut pour l’opérateur de ta SIM', d: 'Prends une box du même opérateur, ou refais le test avec l’autre SIM.' });
    out.push({ t: 'Refais une mesure le soir', d: 'Le réseau mobile ralentit quand beaucoup de gens s’en servent.' });
    return out;
  }

  /* ---------- Boussole ----------
     Le téléphone ne sent pas d'où vient le signal. On retient donc la note à chaque pas,
     et la flèche vise le meilleur endroit trouvé, ou le côté où la note monte.
     Tout repose sur l'orientation et les secousses : pareil sur Android et iPhone. */
  const PAS = 0.65; // mètres
  const newTrail = () => ({ id: Date.now().toString(36), x: 0, y: 0, steps: 0, pts: [] });
  function walk(t, heading, len = PAS) {
    const a = (heading * Math.PI) / 180;
    t.x += Math.sin(a) * len; t.y += Math.cos(a) * len; t.steps++;
  }
  function note(t, score, x = t.x, y = t.y) { t.pts.push({ x, y, s: score }); if (t.pts.length > 600) t.pts.shift(); }

  // Renvoie quoi faire : explorer (pas encore assez de mesures), aller (vers un but), ici (terminé).
  // La flèche garde le même but jusqu'à l'arrivée : elle ne change pas d'avis à chaque pas.
  function guide(t) {
    const here = { x: t.x, y: t.y }, cells = new Map();
    for (const p of t.pts) {
      const k = Math.round(p.x / 1.3) + ',' + Math.round(p.y / 1.3);
      const c = cells.get(k) || { x: 0, y: 0, s: 0, n: 0 };
      c.n++; const w = Math.max(1 / c.n, 0.12);
      c.x += (p.x - c.x) * w; c.y += (p.y - c.y) * w; c.s += (p.s - c.s) * w;
      cells.set(k, c);
    }
    const all = [...cells.values()].filter((c) => c.n > 1);
    if (all.length < 4 || t.steps < 8) return { state: 'explorer', left: Math.max(1, 8 - t.steps) };
    const sure = (c) => c.s - 5 / Math.sqrt(c.n); // une case vue une seule fois compte un peu moins
    const best = all.reduce((m, c) => (sure(c) > sure(m) ? c : m));
    const last = t.pts.slice(-3), now = last.reduce((v, p) => v + p.s, 0) / last.length;
    t.tried ??= [];

    if (t.done) {
      if (dist(here, t.done) < 2.6 && best.s - t.done.s < 8) return { state: 'ici', best: Math.round(best.s) };
      t.done = null;
    }
    if (t.goal) {
      const g = t.goal, used = t.steps - g.from, d = dist(here, g);
      const arrived = d < 0.9, stuck = used > g.max;
      const worse = g.kind !== 'retour' && used >= 3 && now < best.s - 18 && now < g.start - 8;
      if (arrived || stuck || worse) {
        if (g.kind === 'retour') { t.goal = null; t.done = { x: here.x, y: here.y, s: best.s }; return { state: 'ici', best: Math.round(best.s) }; }
        t.tried.push({ x: g.x, y: g.y }); t.goal = null;
      }
    }
    if (!t.goal) {
      // Pente autour du meilleur point : plan ajusté sur les cases à moins de 6 m
      const near = all.filter((c) => dist(c, best) < 6), mean = (f) => near.reduce((v, c) => v + f(c), 0) / near.length;
      const mx = mean((c) => c.x), my = mean((c) => c.y), ms = mean((c) => c.s);
      let xx = 0.3, yy = 0.3, xy = 0, xs = 0, ys = 0;
      for (const c of near) {
        const x = c.x - mx, y = c.y - my, v = c.s - ms;
        xx += x * x; yy += y * y; xy += x * y; xs += x * v; ys += y * v;
      }
      const det = xx * yy - xy * xy, gx = (xs * yy - ys * xy) / det, gy = (ys * xx - xs * xy) / det, slope = Math.hypot(gx, gy);
      const spot = (x, y) => ({ x: best.x + x, y: best.y + y, gain: gx * x + gy * y });
      const sides = [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]].map(([x, y]) => spot(x, y));
      if (slope > 1) sides.push(spot((gx / slope) * 2.6, (gy / slope) * 2.6));
      const fails = t.tried.filter((p) => dist(p, best) < 3.2).length;
      const open = sides.filter((p) => !all.some((c) => dist(c, p) < 1.2) && !t.tried.some((q) => dist(q, p) < 1.5)).sort((p, q) => q.gain - p.gain);
      const aim = best.s < 95 && fails < 3 && open.length && open[0].gain > -5 ? open[0] : null;
      const goal = aim || best, d = dist(goal, here);
      if (!aim && d < 1.3) { t.done = { x: here.x, y: here.y, s: best.s }; return { state: 'ici', best: Math.round(best.s) }; }
      t.goal = { x: goal.x, y: goal.y, kind: aim ? (aim.gain > 3 ? 'monter' : 'essai') : 'retour', from: t.steps, max: Math.round((d / PAS) * 1.6) + 4, start: now };
    }
    const g = t.goal, dx = g.x - here.x, dy = g.y - here.y;
    return { state: 'aller', kind: g.kind, bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360, steps: Math.max(1, Math.round(Math.hypot(dx, dy) / PAS)), best: Math.round(best.s) };
  }

  // Angle entre le haut du téléphone et la cible, de -180 à 180
  const turn = (bearing, heading) => ((bearing - heading + 540) % 360) - 180;
  const order = (a) => (Math.abs(a) < 35 ? 'Tout droit' : Math.abs(a) > 140 ? 'Demi-tour' : a > 0 ? 'À droite' : 'À gauche');

  // Compteur de pas : renvoie true à chaque pas. g = longueur du vecteur d'accélération, ms = horloge
  function stepper() {
    let base = null, smooth = 0, armed = true, last = -1e9;
    return (g, ms) => {
      if (base === null) base = g;
      base += (g - base) * 0.03; smooth += (g - base - smooth) * 0.35;
      if (smooth < 0.2) armed = true;
      if (armed && smooth > 0.9 && ms - last > 320) { armed = false; last = ms; return true; }
      return false;
    };
  }

  const api = { PAS, newTrail, walk, note, guide, turn, order, stepper, MOBILE_BASE, mobileSignal, mobileSpeed, placeAdvice, clamp, curve, median, summarize, netScore, signalScore, cellScore, speedScore, combine, level, estimate, advice };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Moteur = api;
})(typeof self !== 'undefined' ? self : this);
