#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage="$(mktemp -d)"
trap 'rm -r "$stage"' EXIT
mkdir "$stage/Handpan.iconset"
for width in 16 32 128 256 512; do
    sips -z "$width" "$width" assets/Handpan.png --out "$stage/Handpan.iconset/icon_${width}x${width}.png" > /dev/null
    sips -z "$((2*width))" "$((2*width))" assets/Handpan.png --out "$stage/Handpan.iconset/icon_${width}x${width}@2x.png" > /dev/null
done
iconutil -c icns "$stage/Handpan.iconset" -o assets/Handpan.icns
