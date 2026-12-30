#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage="$(mktemp -d mac/.check.XXXXXX)"
trap 'rm -r "$stage"' EXIT

plutil -lint mac/Info.plist
if plutil -extract CFBundleURLTypes xml1 -o - mac/Info.plist >/dev/null 2>&1; then
    echo "The standalone app must not register URL schemes." >&2
    exit 1
fi

xcrun swiftc mac/HandpanWindow.swift mac/Trackpad.swift mac/ForcePad.swift mac/Checks.swift -o "$stage/check"
if [[ -f dist/index.html ]]; then
    "$stage/check" "$PWD/dist/index.html"
else
    "$stage/check"
    echo "Run npm run build before this check to include the full instrument."
fi
