// Lance l'app dans un téléphone Android virtuel et vérifie ce que seul un vrai Android peut montrer.
import { execSync } from 'node:child_process';
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// GitHub limite le nombre de messages : tout part en un seul rapport à la fin
const report = [], say = (t, v) => { report.push(`${t} = ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(report.at(-1)); };
const ID = 'ma.rezozwin.app';
// Le moteur web d'Android (WebView) se relie aux polices des services Google. Quand ces services redémarrent,
// Android ferme les apps reliées. C'est courant juste après le premier démarrage d'un téléphone virtuel :
// on attend donc qu'ils soient stables pendant 90 secondes.
for (let pid = '', since = Date.now(), t0 = since; Date.now() - since < 90000 && Date.now() - t0 < 480000; await wait(3000)) {
  const now = sh('adb shell pidof com.google.android.gms.persistent || true');
  if (!now || now !== pid) { pid = now; since = Date.now(); }
}
sh('adb logcat -c');
sh(`adb shell am start -W -n ${ID}/.MainActivity`);
await wait(12000);
let id = 0, ws;
async function connect() {
  const pid = sh(`adb shell pidof ${ID}`);
  sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((p) => p.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
}
const js = (code) => new Promise((ok, ko) => {
  const n = ++id;
  const stop = setTimeout(() => ko(new Error('pas de réponse de la page (connexion ' + ws.readyState + ') : ' + code.slice(0, 80))), 40000);
  const h = (e) => {
    const m = JSON.parse(e.data);
    if (m.id !== n) return;
    ws.removeEventListener('message', h); clearTimeout(stop);
    m.result?.exceptionDetails ? ko(new Error(m.result.exceptionDetails.exception?.description || 'erreur JS')) : ok(m.result?.result?.value);
  };
  ws.addEventListener('message', h);
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
});
const screen = "return ['#word','#say','#mode','#pill','#introText'].map((s)=>document.querySelector(s)).filter((e)=>e.offsetParent).map((e)=>e.textContent).join(' | ')";
const read = () => js('return await Capacitor.Plugins.WifiSignal.read()');
const need = (ok, what) => { if (!ok) { say('ÉCHEC', what); process.exitCode = 1; } };
const link = () => sh(`adb shell dumpsys activity providers | grep -A40 'gms.fonts' | grep -c '${ID}' || true`);
try {
  await connect();
  say('Liens vers les polices Google au démarrage', link());
  say('Police', await js("await document.fonts.ready; return [...document.fonts].map((f)=>f.weight+' '+f.status).join()"));
  say('Page', await js('return document.title + " " + innerWidth + "x" + innerHeight + " tuto=" + document.querySelector("#tuto").open'));
  const wifi = await read(); say('Signal en Wi-Fi', wifi); need(wifi?.type, 'lecture du signal impossible');
  say('Capteurs', await js("const n={};for(const t of ['deviceorientation','deviceorientationabsolute','devicemotion'])addEventListener(t,(e)=>{n[t]=(n[t]||0)+1});await new Promise(r=>setTimeout(r,2500));return n"));
  const net = await js("const o={};try{const a=performance.now();await fetch('https://cp.cloudflare.com/generate_204?n='+a,{mode:'no-cors',cache:'no-store'});o.ping=Math.round(performance.now()-a)}catch(e){o.ping=String(e)}try{const r=await fetch('https://speed.cloudflare.com/__down?bytes=250000',{cache:'no-store'});o.debit=r.status+' '+(await r.arrayBuffer()).byteLength}catch(e){o.debit=String(e)}return o");
  say('Mesures', net); need(typeof net.ping === 'number', 'temps de réponse impossible'); need(/^200 250000/.test(net.debit), 'débit impossible : ' + net.debit);
  sh('adb shell svc wifi disable'); await wait(8000);
  const cell = await read(); say('Signal mobile', cell); need(cell?.type === 'cellular' && cell.cell?.level !== undefined, 'signal mobile non lu');
  // Le réseau baisse puis remonte : l'app doit le voir
  const levels = [];
  for (const p of [1, 4, 1]) { sh(`adb emu gsm signal-profile ${p}`); let c, before = levels.at(-1)?.[1]; for (let k = 0; k < 8; k++) { await wait(2000); c = (await read()).cell; if (c?.level !== before) break; } levels.push([p, c?.level, c?.rsrp ?? null, c?.tech ?? null]); }
  say('Signal qui varie [réglage, barres, dBm, réseau]', levels); need(new Set(levels.map((l) => l[1])).size > 1, 'le signal ne varie pas');
  say('Liens vers les polices Google ensuite', link());
  await js("document.querySelector('#tuto').close();document.querySelector('#go').click()"); await wait(14000);
  const live = await js(screen); say('Recherche', live); need(await js("return !document.querySelector('#live').hidden"), 'la recherche ne démarre pas');
  await js("document.querySelector('#mark').click();document.querySelector('#roomForm .blue').click()"); for (let k = 0; k < 8; k++) { await wait(2000); say('  marquage ' + (k + 1) * 2 + ' s', (await js("return (document.querySelector('#measuring').hidden?'fini':'mesure '+document.querySelector('#measuring i').style.width)"))); }
  const rooms = await js("return document.querySelector('#rooms').textContent"); say('Marquage', rooms || 'vide'); need(rooms, 'marquage impossible');
  // Fermeture brutale puis réouverture : rien ne doit être perdu
  await js("document.querySelector('[data-tab=live]').click()"); await wait(5000);
  const before = await js("return JSON.parse(localStorage.getItem('rezozwin.chemin')||'{}').trails?.mobile?.pts?.length||0"); await wait(3000);
  ws.close(); sh(`adb shell am force-stop ${ID}`); await wait(2000); sh(`adb shell am start -W -n ${ID}/.MainActivity`); await wait(9000); await connect();
  const after = await js("return JSON.parse(localStorage.getItem('rezozwin.chemin')||'{}').trails?.mobile?.pts?.length||0");
  await js("document.querySelector('#tuto').open&&document.querySelector('#tuto').close();document.querySelector('[data-tab=map]').click()"); await wait(500);
  const again = await js("return document.querySelector('#rooms').textContent");
  say('Après fermeture brutale', `endroits : ${again || 'aucun'}, mesures du chemin : ${before} puis ${after}`); need(again && after >= before && before > 0, 'des données ont été perdues');
} catch (e) { need(false, String(e.message || e)); }
say('App en marche', sh(`adb shell pidof ${ID} || true`) || 'non');
const why = sh(`adb shell dumpsys activity exit-info ${ID} | grep -cE 'process=${ID} reason=(4|5|6|12) ' || true`); need(why === '0', "Android a fermé l'app");
const crash = sh("adb logcat -d -b crash | tail -15 || true").replace(/\n/g, ' ⏎ ');
say('Raison de fermeture', sh(`adb shell dumpsys activity exit-info ${ID} | grep -E 'reason=|description=|subreason' | head -6 || true`).replace(/\s+/g, ' ').slice(0, 700));
say('Version du moteur web', sh("adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true"));
say('Mémoire', sh("adb shell cat /proc/meminfo | grep -E 'MemTotal|MemAvailable' || true").replace(/\s+/g, ' '));
say('Plantage', crash.includes(ID) ? crash.slice(0, 900) : 'aucun'); need(!crash.includes(ID), "l'app a planté");
const all = report.join(' ⏎ ').replace(/\r?\n/g, ' ¶ ');
for (let i = 0; i < Math.min(all.length, 9 * 3500); i += 3500) console.log(`::notice title=Rapport ${1 + i / 3500}::${all.slice(i, i + 3500)}`);
process.exit(process.exitCode || 0);
