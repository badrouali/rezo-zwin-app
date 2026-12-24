// À lancer après « npx cap add android » : ajoute la lecture du signal et ses autorisations.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const main = 'android/app/src/main';
const pkg = `${main}/java/ma/rezozwin/app`;
mkdirSync(pkg, { recursive: true });
for (const f of ['MainActivity.java', 'WifiSignalPlugin.java']) copyFileSync(`native/android/${f}`, `${pkg}/${f}`);
const path = `${main}/AndroidManifest.xml`;
let xml = readFileSync(path, 'utf8');
for (const p of ['INTERNET', 'ACCESS_WIFI_STATE', 'ACCESS_NETWORK_STATE']) {
  const name = `android.permission.${p}`;
  if (!xml.includes(`"${name}"`)) xml = xml.replace('</manifest>', `    <uses-permission android:name="${name}" />\n</manifest>`);
}
writeFileSync(path, xml);
console.log('Android prêt');
