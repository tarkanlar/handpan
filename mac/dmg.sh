#!/bin/bash
set -euo pipefail

fail() { echo "$*" >&2; exit 1; }
[[ $# -le 2 ]] || fail 'Usage: bash mac/dmg.sh [source.app [destination.dmg]]'
[[ "$(uname -s)" == Darwin ]] || fail 'Building the disk image requires macOS.'
command -v uvx >/dev/null || fail 'Install uv to use uvx for disk image packaging.'

root="$(cd "$(dirname "$0")/.." && pwd -P)"
app="${1:-$root/Handpan.app}"
destination="${2:-$root/dist/Handpan.dmg}"
[[ -d "$app" && ! -L "$app" ]] || fail 'Run npm run release:mac first.'
[[ "$destination" == *.dmg && ! -d "$destination" && ! -L "$destination" ]] ||
    fail 'Choose a .dmg file as the destination.'
[[ ! -d "$destination.sha256" && ! -L "$destination.sha256" ]] ||
    fail 'Expected a regular file for the disk image checksum.'
app="$(cd "$app" && pwd -P)"
mkdir -p "$(dirname "$destination")"
output_dir="$(cd "$(dirname "$destination")" && pwd -P)"
filename="$(basename "$destination")"
destination="$output_dir/$filename"
[[ "$destination" != "$app/"* ]] || fail 'Choose a destination outside the app bundle.'
cd "$root"

verify_app() {
    local bundle="$1" arch
    [[ "$(plutil -extract CFBundleIdentifier raw "$bundle/Contents/Info.plist")" == app.pumpit.handpan ]] ||
        fail 'Expected a Handpan application.'
    codesign --verify --strict --all-architectures "$bundle"
    for arch in arm64 x86_64; do
        xcrun lipo "$bundle/Contents/MacOS/Handpan" -verify_arch "$arch"
        codesign -dv --arch "$arch" "$bundle" 2>&1 | grep -x 'Signature=adhoc' >/dev/null ||
            fail "Expected an ad hoc signature for $arch."
    done
}
verify_app "$app"

# Stage next to the destination so a failed build leaves the previous image intact.
work="$(mktemp -d "$output_dir/.handpan.XXXXXX")"
volume="$work/volume"
cleanup() {
    if [[ -d "$volume" ]] && ! rmdir "$volume" 2>/dev/null; then
        hdiutil detach -quiet "$volume" || return
    fi
    rm -r "$work"
}
trap cleanup EXIT

xcrun swift mac/dmg-background.swift "$work/background.png"
[[ -s "$work/background.png" && -s "$work/background@2x.png" ]] ||
    fail 'Missing 1x or 2x disk image artwork.'
image="$work/$filename"
uvx --from dmgbuild==2.0.0 dmgbuild -s mac/dmg-settings.py \
    -D "app=$app" -D "background=$work/background.png" "Handpan" "$image"

hdiutil verify -quiet "$image"
hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$volume" "$image"
[[ "$(readlink "$volume/Applications")" == /Applications ]] || fail 'Invalid Applications link.'
[[ -s "$volume/.background.tiff" && -s "$volume/.DS_Store" ]] || fail 'Missing Finder layout.'
verify_app "$volume/Handpan.app"
diff -qr "$app" "$volume/Handpan.app"
hdiutil detach -quiet "$volume"
(cd "$work" && shasum -a 256 -- "$filename" > "$filename.sha256")
mv -f "$image" "$image.sha256" "$output_dir/"
echo "Verified and packaged $destination"
cat "$destination.sha256"
