#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != Darwin ]]; then
    echo "Building Handpan.app requires macOS." >&2
    exit 1
fi
if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --sdk macosx --find swiftc >/dev/null 2>&1; then
    echo "Swift and the macOS SDK are required. Run xcode-select --install to install Apple's Command Line Tools, then try again." >&2
    exit 1
fi

for input in dist/index.html dist/NOTICES.txt assets/Handpan.icns; do
    if [[ ! -s "$input" ]]; then
        echo "Missing $input. Check the assets and run npm run build first." >&2
        exit 1
    fi
done

check_destination() {
    if [[ ! -e Handpan.app && ! -L Handpan.app ]]; then
        return
    fi
    if [[ -L Handpan.app || ! -x Handpan.app/Contents/MacOS/Handpan ]] ||
       [[ "$(plutil -extract CFBundleIdentifier raw Handpan.app/Contents/Info.plist 2>/dev/null)" != app.pumpit.handpan ]]; then
        echo "Refusing to replace an unexpected Handpan.app. Move it aside and try again." >&2
        exit 1
    fi
}
check_destination

stage="$(mktemp -d mac/.build.XXXXXX)"
cleanup() {
    # Keep the previous build if installing the new bundle failed.
    if [[ -d "$stage/previous.app" && -d "$stage/Handpan.app" ]]; then
        if [[ -e Handpan.app || -L Handpan.app ]] || ! mv "$stage/previous.app" Handpan.app; then
            echo "Your previous build is preserved in $stage/previous.app." >&2
            return
        fi
    fi
    rm -r "$stage"
}
trap cleanup EXIT
contents="$stage/Handpan.app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"

minimum="$(plutil -extract LSMinimumSystemVersion raw mac/Info.plist)"
build_slice() {
    local arch="$1" output="$2"
    xcrun swiftc -O -module-name Handpan -file-prefix-map "$PWD=." \
        -target "$arch-apple-macosx$minimum" -o "$output" \
        mac/Handpan.swift mac/HandpanWindow.swift mac/Trackpad.swift \
        mac/ForcePad.swift mac/BrowserLink.swift mac/PadSocket.swift
}
binary="$contents/MacOS/Handpan"
if [[ "${HANDPAN_UNIVERSAL:-0}" == 1 ]]; then
    build_slice arm64 "$stage/arm64"
    build_slice x86_64 "$stage/x86_64"
    xcrun lipo -create "$stage/arm64" "$stage/x86_64" -output "$binary"
else
    build_slice "$(uname -m)" "$binary"
fi
cp mac/Info.plist "$contents/Info.plist"
cp dist/index.html dist/NOTICES.txt assets/Handpan.icns "$contents/Resources/"

if [[ -n "${SIGN_IDENTITY:-}" && "$SIGN_IDENTITY" != "-" ]]; then
    codesign --force --sign "$SIGN_IDENTITY" --options runtime --timestamp "$stage/Handpan.app"
else
    codesign --force --sign - "$stage/Handpan.app"
fi
codesign --verify --strict "$stage/Handpan.app"
check_destination
if [[ -e Handpan.app ]]; then
    mv Handpan.app "$stage/previous.app"
fi
mv "$stage/Handpan.app" Handpan.app
echo "Built $PWD/Handpan.app"
