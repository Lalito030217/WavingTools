#!/bin/sh
# Regenera js/room-3d.js a partir de room-3d.src.js (solo hace falta al cambiar el código del visor 3D).
cd "$(dirname "$0")" && npm install --no-audit --no-fund && npm run build
