#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
python3 - <<'PY'
from pathlib import Path
from tempfile import TemporaryDirectory
import re
import shutil

source_files = (
    'index.html style.css app.js audio.js drawing.js hand-input.js '
    'hand-tracker.js music.js performance.js webcam.js mark.svg LICENSE NOTICE'
).split()
assets = ('hanken-400.ttf', 'hanken-500.ttf', 'OFL-Hanken-Grotesk.txt')
destination = Path('dist')
if destination.is_symlink() or (destination.exists() and not destination.is_dir()):
    raise SystemExit('dist must be a regular build directory.')

with TemporaryDirectory(prefix='.m3dsacid-build-', dir='.') as temporary:
    output = Path(temporary) / 'dist'
    (output / 'assets').mkdir(parents=True)
    for name in source_files:
        shutil.copyfile(name, output / name)
    for name in assets:
        shutil.copyfile(Path('assets') / name, output / 'assets' / name)
    html = (output / 'index.html').read_text(encoding='utf-8')
    html = html.replace('http://localhost:8080/', 'https://acid.m3dsai.com/')
    html = re.sub(r'^.*<meta name="robots".*\n', '', html, flags=re.MULTILINE)
    (output / 'index.html').write_text(html, encoding='utf-8')

    # Replace the generated directory so files from older builds cannot ship.
    if destination.exists():
        destination.rename(Path(temporary) / 'previous')
    output.rename(destination)
PY
