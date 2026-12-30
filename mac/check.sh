#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage="$(mktemp -d mac/.check.XXXXXX)"
trap 'rm -r "$stage"' EXIT

xcrun swiftc mac/HandpanWindow.swift mac/Trackpad.swift mac/ForcePad.swift mac/Checks.swift -o "$stage/check"
if [[ -f dist/index.html ]]; then
    "$stage/check" "$PWD/dist/index.html"
else
    "$stage/check"
    echo "Run npm run build before this check to include the full instrument."
fi

if [[ -f dist/index.html ]]; then
    xcrun swiftc mac/LinkChecks.swift mac/PadSocket.swift mac/BrowserLink.swift mac/ForcePad.swift -o "$stage/link"
    node scripts/check-link.mjs "$stage/link"
fi
