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
// AndroidX télécharge des emojis via les services Google au démarrage. L'app dépend alors d'eux :
// quand ils redémarrent, Android la ferme. Elle n'en a pas besoin, donc on retire cette étape.
if (!xml.includes('EmojiCompatInitializer')) {
  if (!xml.includes('xmlns:tools')) xml = xml.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  xml = xml.replace('</application>', `
        <provider
            android:name="androidx.startup.InitializationProvider"
            android:authorities="\${applicationId}.androidx-startup"
            android:exported="false"
            tools:node="merge">
            <meta-data android:name="androidx.emoji2.text.EmojiCompatInitializer" tools:node="remove" />
        </provider>
    </application>`);
}
writeFileSync(path, xml);
console.log('Android prêt');
