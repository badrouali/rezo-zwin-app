/* Écrans et mesures. Le même fichier tourne dans l'app Android, l'app iPhone et l'aperçu web. */
{
  const M = self.Moteur, $ = (id) => document.getElementById(id);
  const cap = self.Capacitor, native = !!cap?.isNativePlatform?.(), plug = cap?.Plugins ?? {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const KEY = 'rezozwin.v2', ROOMS = {
    mobile: ['Salon, fenêtre', 'Salon', 'Chambre, fenêtre', 'Chambre', 'Cuisine', 'Étage', 'Terrasse', 'Autre'],
    wifi: ['Salon', 'Chambre', 'Cuisine', 'Bureau', 'Salle de bain', 'Entrée', 'Terrasse', 'Autre'],
  };

  // Deux carnets séparés : le réseau mobile (où poser la box) et le Wi-Fi (la maison une fois la box posée)
  const blank = () => ({ ready: false, demo: false, base: null, box: { x: 0.2, y: 0.2 }, marks: [] });
  let state = { mode: 'mobile', tab: 'live', mobile: blank(), wifi: blank() };
  try {
    const v2 = JSON.parse(localStorage.getItem(KEY)), v1 = JSON.parse(localStorage.getItem('rezozwin.v1'));
    if (v2) state = { ...state, ...v2 };
    else if (v1?.base) state.wifi = { ready: true, demo: v1.demo, base: v1.base, box: v1.box, marks: v1.marks };
  } catch {}
  const cur = () => state[state.mode], mobile = () => state.mode === 'mobile';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

  /* ---------- Mesures ---------- */
  // Dans l'app : petits serveurs publics. Dans l'aperçu web : les fichiers de la page elle-même.
  const PINGS = native
    ? ['https://cp.cloudflare.com/generate_204', 'https://www.gstatic.com/generate_204']
    : ['mesure.txt'];
  const load = (n) => (native ? 'https://speed.cloudflare.com/__down?bytes=' + n : 'charge.txt');
  let seq = 0, pingAt = 0;
  const fresh = (u) => u + (u.includes('?') ? '&' : '?') + 'n=' + Date.now() + seq++;

  async function pingReal() {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 2000), a = performance.now();
    try {
      const r = await fetch(fresh(PINGS[pingAt]), { cache: 'no-store', mode: native ? 'no-cors' : 'same-origin', signal: c.signal });
      if (!native && !r.ok) throw 0;
      return performance.now() - a;
    } catch { pingAt = (pingAt + 1) % PINGS.length; return null; }
    finally { clearTimeout(t); }
  }

  async function speedReal(limit = 3000000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
    let bytes = 0, a = 0;
    try {
      const r = await fetch(fresh(load(limit)), { cache: 'no-store', signal: c.signal });
      if (!r.ok || !r.body) return null;
      const rd = r.body.getReader();
      a = performance.now();
      for (;;) { const { done, value } = await rd.read(); if (done) break; bytes += value.length; if (bytes >= limit) break; }
    } catch {}
    const s = (performance.now() - a) / 1000;
    clearTimeout(t); c.abort();
    return bytes > 50000 && s > 0.005 ? (bytes * 8) / 1e6 / s : null;
  }

  async function radio() {
    try {
      if (plug.WifiSignal) return await plug.WifiSignal.read();
      if (plug.Network) return { type: (await plug.Network.getStatus()).connectionType };
    } catch {}
    return { type: navigator.connection?.type || 'inconnu' };
  }

  /* ---------- Capteurs : orientation et pas (mêmes événements sur Android et iPhone) ---------- */
  const trails = { mobile: M.newTrail(), wifi: M.newTrail() }, trail = () => trails[state.mode];
  // Android peut fermer l'app sans prévenir (services Google qui redémarrent) : on reprend la recherche où elle en était
  const TRAIL = 'rezozwin.chemin';
  try { const o = JSON.parse(localStorage.getItem(TRAIL)); if (Date.now() - o.at < 180000) Object.assign(trails, o.trails); } catch {}
  let kept = 0;
  const keepTrail = () => { if (Date.now() - kept < 2000) return; kept = Date.now(); try { localStorage.setItem(TRAIL, JSON.stringify({ at: kept, trails })); } catch {} };
  const sense = { heading: null, moving: false, src: '' }, isStep = M.stepper();
  const compass = () => cur().demo || (sense.heading !== null && sense.moving);
  const heading = () => (cur().demo ? sim.h : sense.heading);
  function onTurn(e) {
    if (e.alpha === null && !(e.webkitCompassHeading >= 0)) return;
    const src = e.webkitCompassHeading >= 0 ? 'ios' : e.type === 'deviceorientationabsolute' || e.absolute ? 'abs' : 'rel';
    // on garde une seule source, la meilleure, pour que la flèche ne saute pas
    const rank = { '': 0, rel: 1, abs: 2, ios: 3 };
    if (rank[src] < rank[sense.src]) return;
    if (src !== sense.src) { if (sense.src && trail().steps) trails[state.mode] = M.newTrail(); sense.src = src; }
    sense.heading = ((src === 'ios' ? e.webkitCompassHeading : 360 - e.alpha) + (screen.orientation?.angle || 0) + 360) % 360;
    if (!cur().demo) aim();
  }
  function onShake(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null) return;
    sense.moving = true;
    if (isStep(Math.hypot(g.x, g.y, g.z), performance.now()) && !cur().demo && cur().ready && sense.heading !== null) M.walk(trail(), sense.heading);
  }
  const listen = () => { for (const t of ['deviceorientation', 'deviceorientationabsolute']) addEventListener(t, onTurn); addEventListener('devicemotion', onShake); };
  const asks = [self.DeviceMotionEvent, self.DeviceOrientationEvent].filter((c) => typeof c?.requestPermission === 'function');
  // iPhone : l'autorisation doit partir directement d'un appui sur un bouton
  const allow = () => Promise.all(asks.map((c) => c.requestPermission().catch(() => 'denied'))).then(() => listen());
  if (!asks.length) listen();

  // Simulation : maison virtuelle, le bon réseau est caché quelque part
  const sim = { x: 0, y: 0, h: 60, sx: 4, sy: 5 };
  const far = () => M.clamp(Math.hypot(sim.x - sim.sx, sim.y - sim.sy) / 9, 0, 1);
  function simReset() {
    const a = Math.random() * 6.28;
    Object.assign(sim, { x: 0, y: 0, h: Math.round(Math.random() * 360) }, mobile() ? { sx: 6 * Math.sin(a), sy: 6 * Math.cos(a) } : { sx: 0, sy: 0 });
  }
  const pingDemo = async () => {
    const d = far(); await wait(60);
    return Math.random() < Math.max(0, d - 0.6) * 0.5 ? null : 22 + 190 * d ** 2.2 + Math.random() * (4 + 70 * d ** 2);
  };
  const ping = () => (cur().demo ? pingDemo() : pingReal());
  const speed = async () => (cur().demo ? (await wait(500), 60 * (1 - far()) ** 1.6 + 0.4) : speedReal());
  const radioNow = async () => {
    if (!cur().demo) return radio();
    const d = far();
    return mobile()
      ? { type: 'cellular', cell: { rsrp: Math.round(-82 - 38 * d), sinr: Math.round(21 - 24 * d), tech: '4G' } }
      : { type: 'wifi', dbm: Math.round(-45 - 50 * d) };
  };

  function signalOf(r) {
    if (mobile()) return r.cell ? M.mobileSignal(r.cell) : null;
    return r.type === 'wifi' && r.dbm != null ? M.signalScore(r.dbm) : null;
  }
  // En mode 4G/5G, si le téléphone passe par le Wi-Fi, le débit et le temps de réponse ne veulent rien dire
  const viaWifi = (r) => mobile() && !cur().demo && r.type === 'wifi';
  const base = () => (mobile() ? M.MOBILE_BASE : cur().base);

  async function sample(n, onStep) {
    const list = [];
    for (let i = 0; i < n; i++) { list.push(await ping()); onStep?.((i + 1) / n); await wait(cur().demo ? 90 : 220); }
    return list;
  }

  /* ---------- Dessin de l'étoile ---------- */
  const star = (R) => Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? R * 0.7654 : R, a = (i * Math.PI) / 8;
    return (r * Math.sin(a)).toFixed(1) + ',' + (-r * Math.cos(a)).toFixed(1);
  }).join(' ');
  for (const s of document.querySelectorAll('.star'))
    s.innerHTML = '<g class="ping">' + [98, 80, 62, 44, 24].map((R, i) => `<polygon points="${star(R)}"${i === 4 ? ' class="core"' : ''}/>`).join('') + '</g>';
  const rings = [...document.querySelectorAll('#live .star polygon')].reverse(), pulse = document.querySelector('#live .ping');

  /* ---------- Navigation ---------- */
  function show(tab) {
    const on = cur().ready;
    if (on) state.tab = tab;
    $('intro').hidden = on; $('nav').hidden = !on;
    $('live').hidden = !on || tab !== 'live'; $('map').hidden = !on || tab !== 'map';
    for (const b of $('nav').children) b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    $('simBox').hidden = !cur().demo;
    if (!on) intro(); else if (tab === 'map') drawMap(); else loop();
    scrollTo(0, 0); save();
  }
  $('nav').onclick = (e) => e.target.dataset.tab && show(e.target.dataset.tab);
  function switchTo(mode) { state.mode = mode; state.tab = 'live'; delete $('live').dataset.l; show('live'); }

  /* ---------- Accueil ---------- */
  const INTRO = {
    mobile: ['Où poser ta box 4G/5G ?', 'Coupe le Wi-Fi du téléphone et garde les données mobiles. Utilise si possible une SIM du même opérateur que ta future box.', 'Chercher le réseau 4G/5G', 'Vérifier mon Wi-Fi'],
    wifi: ['Où capte ton Wi-Fi ?', 'Mets-toi à côté de ta box. L’app mesure ta connexion là-bas, puis compare chaque pièce à ce point de départ.', 'Je suis à côté de la box', 'Chercher le réseau 4G/5G'],
  };
  function intro(message) {
    const [t, d, go, alt] = INTRO[state.mode];
    $('introT').textContent = t; $('introText').textContent = message || d; $('go').textContent = go; $('alt').textContent = alt;
  }
  async function start(demo) {
    if (!demo && asks.length && sense.heading === null) allow();
    trails[state.mode] = M.newTrail();
    const c = cur(), lock = (v) => { for (const i of ['go', 'alt', 'demo']) $(i).disabled = v; $('calBar').hidden = !v; $('calBar').firstChild.style.width = '0'; };
    c.demo = demo; if (demo) simReset();
    lock(true); $('introText').textContent = mobile() ? 'Je vérifie la connexion…' : 'Reste à côté de la box, je mesure…';
    const r = await radioNow();
    if (viaWifi(r) && !r.cell) { lock(false); return intro('Ton téléphone est encore en Wi-Fi. Coupe-le, garde les données mobiles, puis recommence.'); }
    await ping();
    const sum = M.summarize(await sample(mobile() ? 5 : demo ? 8 : 14, (p) => ($('calBar').firstChild.style.width = p * 85 + '%')));
    const mbps = mobile() || sum.med === null ? null : await speed();
    lock(false);
    if (!demo && !native && (sum.med === null || sum.med < 3))
      return intro('La mesure réelle ne marche pas ici. Vérifie ta connexion, ou essaie la simulation.');
    if (sum.med === null && !r.cell) return intro('Aucune connexion trouvée. Vérifie ton réseau, puis recommence.');
    if (!mobile()) c.base = { med: sum.med, jitter: sum.jitter, mbps };
    c.ready = true; show('live');
  }
  $('go').onclick = () => start(false);
  $('demo').onclick = () => start(true);
  $('alt').onclick = () => switchTo(mobile() ? 'wifi' : 'mobile');

  /* ---------- Écran « Chercher » ---------- */
  const NAME = { bon: 'Bon réseau', moyen: 'Réseau moyen', faible: 'Réseau faible' };
  const WORD = { bon: 'Bon', moyen: 'Moyen', faible: 'Faible' };
  const SAY = { bon: 'Bon endroit', moyen: 'Ça passe, mais il y a mieux', faible: 'Bouge un peu, ça capte mal' };
  let recent = [], shown = null, hist = [], last = null, plan = null, spin = 0;
  const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };

  function vibrate() {
    try { plug.Haptics ? plug.Haptics.vibrate({ duration: 200 }) : navigator.vibrate?.(200); } catch {}
  }

  let session = 0;
  async function loop() {
    const me = ++session, live = () => me === session && cur().ready && state.tab === 'live';
    recent = []; shown = null; hist = []; last = null; plan = null;
    text('word', '…'); text('say', 'Mesure en cours'); $('pill').hidden = true; delete $('live').dataset.l; aim();
    let mbps = null, turn = 0;
    while (live()) {
      if ($('sheet').open || $('tuto').open || document.hidden) { await wait(300); recent = []; continue; }
      const [ms, r] = await Promise.all([ping(), radioNow()]);
      if (!live()) break;
      recent.push({ ms, x: trail().x, y: trail().y }); if (recent.length > 6) recent.shift();
      // iPhone : pas de force de signal, donc un petit téléchargement régulier sert de guide
      if (mobile() && !r.cell && !viaWifi(r) && turn++ % 3 === 1) { mbps = await speedReal(250000); if (!live()) break; }
      pulse.classList.remove('go'); void pulse.getBoundingClientRect(); pulse.classList.add('go');
      if (recent.length >= 3) paint(M.summarize(recent.map((p) => p.ms)), r, mbps);
      await wait(cur().demo ? 250 : 450);
    }
  }

  function title(r) {
    if (cur().demo) return 'Simulation';
    if (mobile()) return r.cell ? [r.cell.operator, r.cell.tech, r.cell.rsrp != null ? r.cell.rsrp + ' dBm' : ''].filter(Boolean).join(' ') : 'Réseau mobile';
    return 'Wi-Fi' + (r.dbm != null ? ` ${r.dbm} dBm` : '');
  }

  function paint(sum, r, mbps) {
    const off = viaWifi(r);
    const now = M.combine({ signal: signalOf(r), net: off ? null : M.netScore(sum, base()), speed: off || mbps === null ? null : M.mobileSpeed(mbps) });
    $('mode').textContent = title(r); $('mark').disabled = now === null;
    if (now === null) {
      last = shown = plan = null; hist = []; delete $('live').dataset.l; $('pill').hidden = true;
      text('word', 'En Wi-Fi'); text('say', 'Coupe le Wi-Fi pour tester la 4G/5G'); aim();
      return;
    }
    // La mesure couvre les dernières secondes : on la range au milieu du chemin parcouru pendant ce temps
    const k = signalOf(r) === null ? recent.length : Math.min(2, recent.length), way = recent.slice(-k);
    if (compass()) keepTrail(M.note(trail(), now, way.reduce((t, p) => t + p.x, 0) / k, way.reduce((t, p) => t + p.y, 0) / k));
    shown = shown === null ? now : shown + (now - shown) * 0.45;
    hist.push(shown); if (hist.length > 7) hist.shift();
    let l = M.level(Math.round(shown));
    // petite marge pour que l'écran ne clignote pas entre deux couleurs
    if (last && l !== last && Math.abs(shown - (['bon', 'moyen'].includes(l) && ['bon', 'moyen'].includes(last) ? 70 : 40)) < 3) l = last;
    if (!compass() && last && last !== 'bon' && l === 'bon') vibrate();
    if (l !== last) { $('live').dataset.l = l; last = l; }
    const on = Math.max(1, Math.ceil(shown / 20));
    rings.forEach((p, i) => p.classList.toggle('on', i < on));
    $('compassOn').hidden = compass() || !asks.length || sense.heading !== null;
    if (!compass()) { // pas de capteurs : on guide au mot, plus chaud ou plus froid
      const move = hist.length > 4 ? shown - hist[0] : 0;
      plan = null; $('pill').hidden = true; text('word', WORD[l]);
      text('say', move > 8 ? 'Ça s’améliore, continue par là' : move < -8 ? 'Ça baisse, reviens en arrière' : SAY[l]);
      return aim();
    }
    $('pill').hidden = false; text('pill', `${NAME[l]}, ${Math.round(shown)} sur 100`);
    const before = plan?.state; plan = M.guide(trail());
    if (plan.state === 'ici' && before && before !== 'ici') vibrate();
    plan.slow = mobile() && !r.cell;
    aim();
  }

  // Tourne la flèche à chaque mouvement du téléphone
  function aim() {
    const on = plan?.bearing !== undefined && compass(), el = $('arrow');
    el.setAttribute('opacity', on ? 1 : 0); $('dial').classList.toggle('aim', on);
    if (!plan) return;
    if (on) {
      const a = M.turn(plan.bearing, heading());
      spin += ((a - spin + 540) % 360 + 360) % 360 - 180; // chemin le plus court
      el.style.transform = `rotate(${spin}deg)`; text('word', M.order(a));
      text('say', `${plan.steps} pas. ` + (plan.kind === 'retour' ? `Retour au meilleur endroit, ${plan.best} sur 100` : plan.kind === 'monter' ? 'Le réseau semble meilleur par là' : 'Vérifie aussi ce côté. Bloqué par un mur ? Fais quelques pas ailleurs'));
    } else if (plan.state === 'ici') {
      text('word', 'C’est ici'); text('say', 'Meilleur endroit trouvé. Marque-le, puis essaie une autre pièce');
    } else {
      text('word', 'Avance'); text('say', plan.slow ? 'Fais 2 pas, attends 3 secondes, recommence. La flèche va apparaître' : `Encore ${plan.left} pas et la flèche apparaît. Change de direction en route`);
    }
  }
  $('compassOn').onclick = () => allow();
  $('restart').onclick = () => { trails[state.mode] = M.newTrail(); if (cur().demo) simReset(); loop(); };
  const simStep = () => { M.walk(trail(), sim.h); const a = (sim.h * Math.PI) / 180; sim.x += Math.sin(a) * M.PAS; sim.y += Math.cos(a) * M.PAS; };
  const hold = (id, f, every) => { // appui long = répétition
    let t; const stop = () => clearInterval(t), b = $(id);
    b.onpointerdown = () => { f(); stop(); t = setInterval(f, every); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
    b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
    b.oncontextmenu = (e) => e.preventDefault();
  };
  hold('sF', simStep, 420);
  hold('sL', () => { sim.h = (sim.h + 345) % 360; aim(); }, 90);
  hold('sR', () => { sim.h = (sim.h + 15) % 360; aim(); }, 90);

  /* ---------- Marquer un endroit ---------- */
  const sheet = $('sheet');
  const chips = () => ($('chips').innerHTML = ROOMS[state.mode].map((r, i) => `<label><input type="radio" name="room" value="${r}"${i ? '' : ' checked'}><span>${r}</span></label>`).join(''));
  $('chips').onchange = (e) => { $('other').hidden = e.target.value !== 'Autre'; if (!$('other').hidden) $('other').focus(); };
  $('mark').onclick = () => {
    chips(); $('other').hidden = true;
    $('roomForm').hidden = false; $('measuring').hidden = true;
    $('cost').textContent = cur().demo ? 'Simulation : les chiffres sont inventés.' : native ? 'La mesure utilise jusqu’à 3 Mo de données.' : 'La mesure utilise moins de 1 Mo de données.';
    sheet.showModal();
  };
  $('cancel').onclick = () => sheet.close();
  sheet.oncancel = (e) => { if (!$('measuring').hidden) e.preventDefault(); };
  $('roomForm').onsubmit = async (e) => {
    e.preventDefault();
    let room = new FormData(e.target).get('room');
    if (room === 'Autre') { room = $('other').value.trim(); if (!room) return $('other').focus(); }
    $('roomForm').hidden = true; $('measuring').hidden = false;
    const bar = $('measuring').querySelector('i'); bar.style.width = '0';
    const c = cur(), r = await radioNow(), off = viaWifi(r);
    const sum = off ? null : M.summarize(await sample(10, (p) => (bar.style.width = p * 70 + '%')));
    const mbps = off || sum.med === null ? null : await speed(), r2 = await radioNow();
    bar.style.width = '100%';
    const score = M.combine({
      signal: signalOf(r2), net: off ? null : M.netScore(sum, base()),
      speed: mbps === null ? null : mobile() ? M.mobileSpeed(mbps) : c.base.mbps ? M.speedScore(mbps, c.base.mbps) : null,
    });
    if (score === null) { sheet.close(); return show('live'); }
    const old = c.marks.find((m) => m.room === room), k = c.marks.length;
    // Avec la boussole, l'endroit se place tout seul sur la carte (16 m de large)
    const t = trail(); if (!k) c.frame = t.id;
    const spot = compass() && c.frame === t.id ? { x: M.clamp(0.5 + t.x / 16, 0.12, 0.88), y: M.clamp(0.5 - t.y / 16, 0.1, 0.92) }
      : old || { x: 0.5 + 0.3 * Math.cos(k * 2.4), y: 0.5 + 0.3 * Math.sin(k * 2.4) };
    const m = { room, score, mbps, ms: off ? undefined : sum.med, dbm: mobile() ? r2.cell?.rsrp : r2.dbm, x: spot.x, y: spot.y };
    old ? c.marks.splice(c.marks.indexOf(old), 1, m) : c.marks.push(m);
    $('other').value = ''; sheet.close(); show('map');
    [...$('plan').querySelectorAll('.pin')].find((p) => p.dataset.room === room)?.classList.add('new');
  };

  /* ---------- Carte ---------- */
  const mix = (s) => { // rouge -> jaune -> vert
    const A = [194, 47, 35], B = [244, 176, 41], C = [10, 125, 84];
    const [p, q, t] = s < 50 ? [A, B, s / 50] : [B, C, (s - 50) / 50];
    return p.map((v, i) => Math.round(v + (q[i] - v) * t));
  };
  function heat() {
    const c = $('heat'), g = c.getContext('2d'), n = c.width, im = g.createImageData(n, n);
    if (cur().marks.length) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const e = M.estimate(cur().marks, (x + 0.5) / n, (y + 0.5) / n), o = (y * n + x) * 4;
      im.data.set([...mix(e.score), 190 * M.clamp(1.25 - e.near / 0.3, 0, 1)], o);
    }
    g.putImageData(im, 0, 0);
  }
  const place = (el, p) => { el.style.left = p.x * 100 + '%'; el.style.top = p.y * 100 + '%'; };
  function pin(p, label, score) {
    const el = document.createElement('button');
    el.className = 'pin' + (score === undefined ? ' box' : ''); el.append(label);
    if (score !== undefined) { const b = document.createElement('b'); b.textContent = score; el.append(b); el.dataset.l = M.level(score); el.dataset.room = p.room; }
    el.setAttribute('aria-label', label + (score === undefined ? '' : `, ${score} sur 100`) + ', flèches pour déplacer');
    place(el, p);
    const move = (x, y) => { const w = el.offsetWidth / 2 / $('plan').clientWidth + 0.01; p.x = M.clamp(x, w, 1 - w); p.y = M.clamp(y, 0.06, 0.94); place(el, p); heat(); };
    el.onpointerdown = (e) => el.setPointerCapture(e.pointerId);
    el.onpointermove = (e) => { if (!el.hasPointerCapture(e.pointerId)) return; const b = $('plan').getBoundingClientRect(); move((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
    el.onpointerup = () => { save(); tips(); };
    el.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); move(p.x + d[0] * 0.03, p.y + d[1] * 0.03); save(); tips(); } };
    return el;
  }
  function tips() {
    $('tips').replaceChildren(...(mobile() ? M.placeAdvice(cur().marks) : M.advice(cur().marks, cur().box, cur().base)).map((a) => {
      const li = document.createElement('li'), b = document.createElement('b'); b.textContent = a.t; li.append(b, a.d); return li;
    }));
  }
  function drawMap() {
    for (const p of $('plan').querySelectorAll('.pin')) p.remove();
    $('plan').append(...(mobile() ? [] : [pin(cur().box, 'Box')]), ...cur().marks.map((m) => pin(m, m.room, m.score)));
    const top = [...cur().marks].sort((a, b) => b.score - a.score)[0], sure = mobile() && cur().marks.length > 2 && top.score >= 40;
    if (sure) [...$('plan').querySelectorAll('.pin')].find((p) => p.dataset.room === top.room).classList.add('best');
    $('mapNote').textContent = (mobile() ? 'Glisse un endroit pour corriger sa place.' : 'Glisse la box et chaque pièce à leur place.') + ' Entre les marqueurs, la couleur est une estimation.';
    $('other-mode').textContent = mobile() ? 'Box installée ? Vérifie ton Wi-Fi' : 'Chercher le réseau 4G/5G';
    $('recal').hidden = mobile();
    const n = cur().marks.length, good = cur().marks.filter((m) => m.score >= 70).length;
    $('mapTitle').textContent = sure ? `Pose ta box ici\u00a0: ${top.room}` : n ? `Bon réseau dans ${good} endroit${good > 1 ? 's' : ''} sur ${n}` : 'Marque ton premier endroit';
    $('rooms').replaceChildren(...[...cur().marks].sort((a, b) => b.score - a.score).map((m) => {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><small></small><button>×</button><div class="m"><i></i></div>';
      li.children[0].textContent = m.room;
      li.children[1].textContent = [m.dbm != null ? m.dbm + ' dBm' : '', m.ms === null ? 'pas de réponse' : m.ms === undefined || m.dbm != null ? '' : Math.round(m.ms) + ' ms', m.mbps ? (m.mbps < 10 ? m.mbps.toFixed(1).replace('.', ',') : Math.round(m.mbps)) + ' Mb/s' : ''].filter(Boolean).join(', ');
      li.children[2].setAttribute('aria-label', 'Supprimer ' + m.room);
      li.children[2].onclick = () => { const i = cur().marks.indexOf(m); cur().marks.splice(i, 1); drawMap(); save(); toast(m.room + ' supprimé', () => { cur().marks.splice(i, 0, m); drawMap(); save(); }); };
      const bar = li.querySelector('i'); bar.style.width = m.score + '%'; bar.style.background = `var(--${M.level(m.score)})`;
      return li;
    }));
    heat(); tips();
  }
  let tt;
  function toast(text, undo) {
    const t = $('toast'); t.firstChild.textContent = text; t.hidden = false;
    t.lastChild.onclick = () => { undo(); t.hidden = true; };
    clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 6000);
  }
  $('other-mode').onclick = () => switchTo(mobile() ? 'wifi' : 'mobile');
  $('recal').onclick = () => { cur().ready = false; show('live'); };
  $('wipe').onclick = () => {
    const mode = state.mode, old = cur();
    state[mode] = blank(); show('live');
    toast('Tout est effacé', () => { state.mode = mode; state[mode] = old; show('map'); });
  };
  /* ---------- Mode d'emploi ---------- */
  const st = (x, y, r, fill = '#fff', cls = '') => `<g transform="translate(${x} ${y})" class="${cls}">` + [1, 0.72, 0.42].map((k, i) => `<polygon points="${star(r * k)}" fill="${fill}" opacity="${[0.3, 0.5, 1][i]}"/>`).join('') + '</g>';
  const tx = (x, y, t, size = 15, fill = '#fff', a = 'middle') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="${fill}" text-anchor="${a}">${t}</text>`;
  const ph = (x, y, w, h, fill, inner) => `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="14" fill="#14173a"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="10" fill="${fill}"/>${inner}</g>`;
  const tag = (x, y, w, fill, t, n, ink = '#fff') => `<rect x="${x - w / 2}" y="${y - 20}" width="${w}" height="40" rx="11" fill="${fill}"/>${tx(x, y - 4, t, 12, ink)}${tx(x, y + 13, n, 15, ink)}`;
  const G = '#0a7d54', Y = '#f4b029', R = '#c22f23', K = '#231600';
  const STEPS = [
    ['Prépare ton téléphone', ['Coupe le Wi-Fi et active les données mobiles.', 'Vérifie que 4G ou 5G s’affiche en haut de l’écran.', 'Utilise une SIM du même opérateur que ta future box.'],
      ph(85, 5, 130, 190, '#fff', tx(113, 28, '4G', 17, '#14173a', 'end') + `<rect x="17" y="46" width="96" height="42" rx="12" fill="#d9dbea"/>${tx(65, 72, 'Wi-Fi coupé', 13, '#575b80')}<rect x="17" y="96" width="96" height="42" rx="12" fill="${G}"/>${tx(65, 122, 'Données', 13)}` + [0, 1, 2, 3].map((i) => `<rect x="${17 + i * 9}" y="${28 - i * 4 - 4}" width="6" height="${i * 4 + 4}" fill="#14173a"/>`).join(''))],
    ['Suis la flèche', ['Touche « Chercher le réseau 4G/5G ». Tiens le téléphone à plat, devant toi.', 'Fais une dizaine de pas : la flèche apparaît. Suis-la doucement jusqu’à « C’est ici ».', 'Rouge : faible. Jaune : moyen. Vert : bon.'],
      [[R, 'À gauche', '#fff', -60], [Y, 'Tout droit', K, 0], [G, 'C’est ici', '#fff']].map(([c, t, k, d], i) => ph(6 + i * 99, 44 - i * 20, 90, 150, c, (d === undefined ? st(45, 62, 32, k) : `<path transform="translate(45 62) rotate(${d}) scale(.4)" d="M0-90 50 4 18-4V62H-18V-4L-50 4Z" fill="${k}"/>`) + tx(45, 126, t, 14, k))).join('')],
    ['Marque les bons endroits', ['Arrête-toi et touche « Marquer cet endroit ».', 'Choisis la pièce, puis ne bouge pas pendant la mesure.', 'Fais-le à trois endroits ou plus : près des fenêtres, à l’étage, sur la terrasse.'],
      ph(85, 5, 130, 190, G, st(65, 62, 40) + tx(65, 128, 'Bon', 20) + '<rect x="14" y="142" width="102" height="32" rx="9" fill="#fff"/>' + tx(65, 162, 'Marquer', 13, '#14173a')) + '<circle cx="204" cy="176" r="17" fill="#2a3fc4" fill-opacity=".35" stroke="#2a3fc4" stroke-width="4"/><circle cx="204" cy="176" r="8" fill="#2a3fc4"/>'],
    ['Lis la carte', ['Ouvre « Carte et conseils ».', 'Les endroits se placent selon tes pas. Glisse-les si besoin.', '« Box ici » indique le meilleur endroit pour poser ta box. Les conseils sont juste en dessous.'],
      `<rect x="40" y="5" width="220" height="190" rx="20" fill="#eef0fb"/><circle cx="105" cy="130" r="58" fill="${G}" opacity=".28"/><circle cx="195" cy="62" r="48" fill="${Y}" opacity=".35"/><circle cx="210" cy="150" r="38" fill="${R}" opacity=".25"/>` + tag(105, 130, 78, G, 'Fenêtre', 94) + tag(195, 60, 76, Y, 'Terrasse', 65, K) + tag(212, 150, 62, R, 'Salon', 32) + `<rect x="70" y="80" width="70" height="24" rx="9" fill="#2a3fc4"/>` + tx(105, 97, 'Box ici', 13)],
    ['Ensuite, vérifie le Wi-Fi', ['Une fois la box installée, rallume le Wi-Fi et place-toi à côté d’elle.', 'Dans l’app, choisis « Vérifier mon Wi-Fi », puis touche « Je suis à côté de la box ».', 'Marque ensuite chaque pièce pour voir où le Wi-Fi est faible.'],
      [90, 64, 38].map((r, i) => `<circle cx="150" cy="105" r="${r}" fill="#fff" opacity="${0.1 + i * 0.07}"/>`).join('') + '<path d="M118 98v-34M182 98v-34" stroke="#fff" stroke-width="7" stroke-linecap="round"/><rect x="98" y="94" width="104" height="38" rx="11" fill="#fff"/>' + tx(150, 119, 'Box', 17, '#2a3fc4')],
  ];
  const tuto = $('tuto'), slides = $('slides');
  let step = 0;
  slides.innerHTML = STEPS.map(([t, l, art]) => `<section class="slide"><div class="wrap"><div class="art" aria-hidden="true"><svg viewBox="0 0 300 200">${art}</svg></div><h2>${t}</h2><ol>${l.map((x) => `<li>${x.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»').replace(/ :/g, '\u00a0:')}</li>`).join('')}</ol></div></section>`).join('');
  $('dots').innerHTML = STEPS.map(() => '<i></i>').join('');
  function mark(i) {
    step = i;
    $('tutoN').textContent = `Étape ${i + 1} sur ${STEPS.length}`;
    [...$('dots').children].forEach((d, k) => d.classList.toggle('on', k === i));
    $('prev').disabled = !i; $('prev').style.opacity = i ? 1 : 0.4;
    $('next').textContent = i === STEPS.length - 1 ? 'C’est compris' : 'Suivant';
    [...slides.children].forEach((s, k) => (s.inert = k !== i));
  }
  const go = (i, smooth = true) => { slides.scrollTo({ left: i * slides.clientWidth, behavior: smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant' }); mark(i); };
  let settle;
  slides.onscroll = () => { clearTimeout(settle); settle = setTimeout(() => { const i = Math.round(slides.scrollLeft / slides.clientWidth); if (i !== step) mark(i); }, 90); };
  function openTuto(i = 0) { tuto.showModal(); go(i, false); slides.focus({ preventScroll: true }); }
  tuto.onclose = () => { try { localStorage.setItem('rezozwin.tuto', '2'); } catch {} };
  tuto.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(M.clamp(step + d, 0, STEPS.length - 1)); } };
  $('next').onclick = () => (step === STEPS.length - 1 ? tuto.close() : go(step + 1));
  $('prev').onclick = () => go(step - 1);
  $('skip').onclick = () => tuto.close();
  for (const b of document.querySelectorAll('[data-help]')) b.onclick = () => openTuto(mobile() ? 0 : STEPS.length - 1);

  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
  show(state.tab);
  // Premier lancement : le mode d'emploi s'ouvre tout seul
  let seen = false;
  try { seen = localStorage.getItem('rezozwin.tuto') === '2'; } catch {}
  if (!seen) openTuto();
}
