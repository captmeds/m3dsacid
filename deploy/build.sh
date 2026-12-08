#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist/assets
cp index.html style.css app.js audio.js drawing.js hand-input.js hand-tracker.js music.js performance.js webcam.js mark.svg LICENSE NOTICE dist/
cp assets/hanken-400.ttf assets/hanken-500.ttf assets/OFL-Hanken-Grotesk.txt dist/assets/
sed 's|http://localhost:8080/|https://acid.m3dsai.com/|g; /name="robots"/d' index.html > dist/index.html
