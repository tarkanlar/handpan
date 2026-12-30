#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

contents=Handpan.app/Contents
version="$(plutil -extract CFBundleShortVersionString raw mac/Info.plist)"
archive="Handpan-$version-macOS.zip"

# The download link is generated from the package version.
if [[ "$version" != "$(node -p "require('./package.json').version")" ]]; then
    echo "The website version must match the Mac bundle version." >&2
    exit 1
fi
# Only distribute the bundle built against the current web release.
cmp mac/Info.plist "$contents/Info.plist"
for input in dist/index.html dist/NOTICES.txt assets/Handpan.icns; do
    cmp "$input" "$contents/Resources/${input##*/}"
done

stage="$(mktemp -d mac/.package.XXXXXX)"
trap 'rm -r "$stage"' EXIT
cp -R Handpan.app "$stage/"
(
    cd "$stage"
    # Keep ZIP metadata stable and only ship the signed app files.
    export TZ=UTC
    files=(
        "$contents/Info.plist"
        "$contents/MacOS/Handpan"
        "$contents/Resources/Handpan.icns"
        "$contents/Resources/NOTICES.txt"
        "$contents/Resources/index.html"
        "$contents/_CodeSignature/CodeResources"
    )
    touch -t 200001010000 "${files[@]}"
    zip -q -X "$archive" "${files[@]}"
    ditto -x -k "$archive" extracted
    diff -r Handpan.app extracted/Handpan.app
    binary="extracted/$contents/MacOS/Handpan"
    test -x "$binary"
    xcrun lipo "$binary" -verify_arch arm64
    xcrun lipo "$binary" -verify_arch x86_64
    codesign --verify --strict --all-architectures extracted/Handpan.app
    if LC_ALL=C grep -arFq '/Users/' extracted/Handpan.app; then
        echo "Found a local user path in the release." >&2
        exit 1
    fi
    shasum -a 256 "$archive" > "$archive.sha256"
)
mv "$stage/$archive" "$stage/$archive.sha256" dist/
echo "Verified and packaged dist/$archive"
