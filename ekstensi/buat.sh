#!/bin/sh
# Membuat ZIP ekstensi. capital.js diambil dari aplikasi Android agar keduanya selalu sama. Pakai: sh ekstensi/buat.sh <hasil.zip>
set -e
A=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); D="$T/ekstensi-capital"; mkdir "$D"
cp "$A"/ekstensi/*.json "$A"/ekstensi/*.js "$A"/ekstensi/*.html "$A"/ekstensi/*.png "$A/app/src/main/assets/capital.js" "$D/"
mkdir -p "$(dirname "$1")"; O=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); rm -f "$O"
(cd "$T" && zip -qr "$O" ekstensi-capital); rm -rf "$T"
