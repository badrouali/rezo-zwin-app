// À lancer après « npx cap add ios » : explique à l'utilisateur pourquoi l'app lit les mouvements.
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'ios/App/App/Info.plist';
let xml = readFileSync(path, 'utf8');
if (!xml.includes('NSMotionUsageDescription'))
  xml = xml.replace(/<\/dict>\s*<\/plist>/, '\t<key>NSMotionUsageDescription</key>\n\t<string>Les mouvements du téléphone servent à la flèche qui te guide vers le meilleur réseau.</string>\n</dict>\n</plist>');
writeFileSync(path, xml);
console.log('iPhone prêt');
