#!/bin/sh
# Prépare la version qui s'ouvre dans un navigateur (Safari, Chrome) dans le dossier dist/
set -e
rm -rf dist && mkdir dist && cp www/* dist/
cp assets/icon.png dist/icon.png
echo ok > dist/mesure.txt
# données au hasard, non compressibles, pour mesurer le débit
head -c 900000 /dev/urandom > dist/charge.bin
sed -i 's/charge\.txt/charge.bin/' dist/app.js
sed -i 's#</title>#</title>\n<link rel="icon" href="icon.png"><link rel="apple-touch-icon" href="icon.png"><link rel="manifest" href="app.webmanifest">\n<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="theme-color" content="\#2a3fc4">#' dist/index.html
printf '{"name":"Rézo Zwin","short_name":"Rézo Zwin","start_url":"./","display":"standalone","background_color":"#2a3fc4","theme_color":"#2a3fc4","icons":[{"src":"icon.png","sizes":"1024x1024","type":"image/png"}]}' > dist/app.webmanifest
