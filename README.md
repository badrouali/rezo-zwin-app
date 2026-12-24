# Rézo Zwin

**Trouve où le réseau 4G/5G est le meilleur chez toi, pour bien placer ta box.**

Tu marches, une flèche te guide, l'écran passe du rouge au vert, et une carte montre où poser la box. Une fois la box installée, l'app vérifie aussi le Wi-Fi pièce par pièce.

- **État** : première version, en cours de compilation et de test
- **Téléphones** : Android 10 ou plus récent conseillé (la force du signal 4G/5G n'est pas lue avant) ; version iPhone prévue plus tard
- **Langue** : français
- **Nom** : provisoire

## Installer l'app Android

1. Sur le téléphone, ouvrir [rezo-zwin.apk](https://github.com/badrouali/rezo-zwin-app/releases/latest/download/rezo-zwin.apk).
2. Ouvrir le fichier téléchargé et autoriser l'installation si Android le demande.

C'est une version de test, signée avec une clé de test : elle ne convient pas au Play Store.

## Comment ça marche

1. **Réseau 4G/5G** : Wi-Fi coupé, on suit la flèche ; l'écran passe du rouge au jaune puis au vert. On marque les bons endroits, et la carte dit où poser la box.
2. **Wi-Fi** : une fois la box posée, on vérifie chaque pièce par rapport à une mesure prise à côté d'elle.

Un mode d'emploi en cinq étapes s'ouvre au premier lancement ; on le retrouve avec le bouton « Aide ».

## La boussole

Un téléphone ne sent pas d'où vient le signal. L'app retient la note du réseau à chaque pas (orientation et secousses du téléphone), et la flèche vise le meilleur endroit trouvé ou le côté où la note monte. Le principe est le même sur Android et iPhone. Dans les essais simulés, l'arrivée est entre 0,3 et 3,6 m du meilleur point. Changer d'étage : toucher « Recommencer la recherche ».

Le résultat 4G/5G vaut pour l'opérateur de la SIM du téléphone.

| | Android | iPhone |
|---|---|---|
| Force du signal 4G/5G et Wi-Fi | oui | non, Apple ne la donne pas aux apps |
| Temps de réponse, stabilité, débit | oui | oui |

## Données et vie privée

Pas de compte et pas de publicité. L'app ne demande pas la position. Les marqueurs restent sur le téléphone. Les mesures contactent des serveurs de Cloudflare et de Google. Chaque marquage utilise jusqu'à 3 Mo ; sur iPhone, la recherche 4G/5G télécharge aussi 250 Ko toutes les quelques secondes.

## Fabriquer l'app Android

GitHub la fabrique à chaque envoi de code. Sur un ordinateur, avec Node 22 et Android Studio :

    npm install
    npm run android
    npx cap open android

## Fabriquer l'app iPhone

Sur un Mac avec Xcode : `npm install`, `npm run ios`, puis `npx cap open ios`.

## Organisation

- `www/engine.js` : calcul des notes et des conseils (testé par `npm test`)
- `www/app.js`, `www/index.html` : écrans et mesures
- `native/android/` : lecture du signal sur Android
- `scripts/setup-android.mjs` : branche cette lecture dans le projet Android

## Tests

    npm test

Les tests vérifient le calcul des notes, les conseils, le compteur de pas et la boussole (300 parcours simulés). À chaque envoi, GitHub lance aussi l'app sur un téléphone Android virtuel (`tests/emulateur.mjs`).

## Technique

Écrans en HTML, CSS et JavaScript sans bibliothèque, mis en application avec [Capacitor](https://capacitorjs.com) 8. La lecture du signal Android est écrite en Java.

## Licence

Aucune licence ouverte : tous droits réservés.

## Pas encore vérifié

L'app sur de vrais téléphones, et la compilation iPhone.
