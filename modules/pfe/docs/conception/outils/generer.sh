#!/bin/sh
# Régénère les pièces de conception/ : diagrammes, script SQL, dictionnaire de données.
#
#   conception/outils/generer.sh [URL d'une base vide passée par toutes les migrations]
#
# Il faut Python 3, Graphviz (dot), psql, Node.js (npx) et un Chromium pour Mermaid : celui de
# Playwright convient, désigné par PUPPETEER_EXECUTABLE_PATH.
set -eu
ici=$(cd "$(dirname "$0")" && pwd)
dossier="$(dirname "$ici")/diagrammes"
base=${1:-postgresql://pfe:pfe@localhost:5432/pfe_conception}

python3 "$ici/cas.py"
python3 "$ici/schema.py" "$base"
dot -Tsvg "$dossier/modele-conceptuel.dot" -o "$dossier/modele-conceptuel.svg"
for source in "$dossier"/sequence-*.mmd; do
  PUPPETEER_SKIP_DOWNLOAD=1 npx -y -p @mermaid-js/mermaid-cli@11.17.1 mmdc -q \
    -c "$dossier/mermaid.config.json" -p "$ici/puppeteer.json" \
    -i "$source" -o "${source%.mmd}.svg" -b transparent
  echo "$(basename "${source%.mmd}").svg"
done
