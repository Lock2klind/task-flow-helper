#!/bin/sh
set -e
mkdir -p dist
cp -r server.js package.json public dist/
cp run.sh dist/
chmod 755 dist/run.sh
