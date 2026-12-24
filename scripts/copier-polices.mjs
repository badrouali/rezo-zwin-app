// La police est livrée dans l'app : rien à télécharger, même quand le réseau est mauvais.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('www/fonts', { recursive: true });
for (const w of [400, 600, 700]) {
  const f = `readex-pro-latin-${w}-normal.woff2`;
  copyFileSync(`node_modules/@fontsource/readex-pro/files/${f}`, `www/fonts/${f}`);
}
