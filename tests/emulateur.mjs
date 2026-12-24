// Lance l'app dans un téléphone Android virtuel et vérifie ce que seul un vrai Android peut montrer.
import { execSync } from 'node:child_process';
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (t, v) => console.log(`::notice title=${t}::${typeof v === 'string' ? v : JSON.stringify(v)}`);
const ID = 'ma.rezozwin.app';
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
  const n = ++id, h = (e) => {
    const m = JSON.parse(e.data);
    if (m.id !== n) return;
    ws.removeEventListener('message', h);
    m.result?.exceptionDetails ? ko(new Error(m.result.exceptionDetails.exception?.description || 'erreur JS')) : ok(m.result?.result?.value);
  };
  ws.addEventListener('message', h);
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
});
const screen = "return ['#word','#say','#mode','#pill','#introText'].map((s)=>document.querySelector(s)).filter((e)=>e.offsetParent).map((e)=>e.textContent).join(' | ')";
const read = () => js('return await Capacitor.Plugins.WifiSignal.read()');
const need = (ok, what) => { if (!ok) { console.log(`::error title=Essai::${what}`); process.exitCode = 1; } };
try {
  await connect();
  say('Page', await js('return document.title + " " + innerWidth + "x" + innerHeight + " tuto=" + document.querySelector("#tuto").open'));
  const wifi = await read(); say('Signal en Wi-Fi', wifi); need(wifi?.type, 'lecture du signal impossible');
  say('Capteurs', await js("const n={};for(const t of ['deviceorientation','deviceorientationabsolute','devicemotion'])addEventListener(t,(e)=>{n[t]=(n[t]||0)+1});await new Promise(r=>setTimeout(r,2500));return n"));
  const net = await js("const o={};try{const a=performance.now();await fetch('https://cp.cloudflare.com/generate_204?n='+a,{mode:'no-cors',cache:'no-store'});o.ping=Math.round(performance.now()-a)}catch(e){o.ping=String(e)}try{const r=await fetch('https://speed.cloudflare.com/__down?bytes=250000',{cache:'no-store'});o.debit=r.status+' '+(await r.arrayBuffer()).byteLength}catch(e){o.debit=String(e)}return o");
  say('Mesures', net); need(typeof net.ping === 'number', 'temps de réponse impossible'); need(/^200 250000/.test(net.debit), 'débit impossible : ' + net.debit);
  sh('adb shell svc wifi disable'); await wait(8000);
  const cell = await read(); say('Signal en 4G', cell); need(cell?.type === 'cellular' && cell.cell?.rsrp !== undefined, 'signal 4G non lu');
  await js("document.querySelector('#tuto').close();document.querySelector('#go').click()"); await wait(14000);
  const live = await js(screen); say('Recherche', live); need(await js("return !document.querySelector('#live').hidden"), 'la recherche ne démarre pas');
  await js("document.querySelector('#mark').click();document.querySelector('#roomForm .blue').click()"); await wait(16000);
  const rooms = await js("return document.querySelector('#rooms').textContent"); say('Marquage', rooms || 'vide'); need(rooms, 'marquage impossible');
} catch (e) { need(false, String(e.message || e)); }
const crash = sh("adb logcat -d -b crash | tail -15 || true").replace(/\n/g, ' ⏎ ');
say('Plantage', crash.includes(ID) ? crash.slice(0, 900) : 'aucun'); need(!crash.includes(ID), "l'app a planté");
process.exit(process.exitCode || 0);
