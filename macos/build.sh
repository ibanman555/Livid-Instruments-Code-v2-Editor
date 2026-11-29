#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
python3 extract_editor.py

version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' Info.plist)
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/code2-build.XXXXXX")
trap 'rm -rf "$build_dir"' EXIT

app="$build_dir/Code 2 Offline Editor.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" dist
cp Info.plist "$app/Contents/Info.plist"
cp site/Livid.icns "$app/Contents/Resources/Livid.icns"

for arch in amd64 arm64; do
  CGO_ENABLED=0 GOOS=darwin GOARCH="$arch" go build -trimpath -ldflags="-s -w" -o "$build_dir/$arch" .
done
lipo -create -output "$app/Contents/MacOS/Code2OfflineEditor" "$build_dir/amd64" "$build_dir/arm64"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" "$build_dir/Code2-Offline-Editor-v$version-macOS.zip"
mv "$build_dir/Code2-Offline-Editor-v$version-macOS.zip" dist/
echo "dist/Code2-Offline-Editor-v$version-macOS.zip"
