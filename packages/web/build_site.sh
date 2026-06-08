#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DIST_DIR="$SCRIPT_DIR/dist"

rm -rf "$DIST_DIR"
mkdir -p "$DIST_DIR"

if [ "${DEPLOY_DEMO_ONLY:-false}" = "true" ]; then
  ENTRYPOINT="demo.html"
else
  ENTRYPOINT="index.html"
fi

for asset in \
  index.html \
  demo.html \
  styles.css \
  app.js \
  demo.js \
  detail-panel.js \
  pwa.js \
  service-worker.js \
  manifest.webmanifest \
  icon.svg
do
  if [ -f "$SCRIPT_DIR/$asset" ]; then
    cp "$SCRIPT_DIR/$asset" "$DIST_DIR/$asset"
  fi
done

cp "$SCRIPT_DIR/$ENTRYPOINT" "$DIST_DIR/index.html"
