#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUT_DIR="$REPO_ROOT/dist/macos"
APP_BUNDLE="$OUT_DIR/IELTSVocabReader.app"

rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources/scripts"

cp "$SCRIPT_DIR/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp "$REPO_ROOT/app/assets/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
cp -R "$REPO_ROOT/app" "$APP_BUNDLE/Contents/Resources/app"
cp "$REPO_ROOT/scripts/server.py" "$APP_BUNDLE/Contents/Resources/scripts/server.py"
chmod +x "$APP_BUNDLE/Contents/Resources/scripts/server.py"

MOD_CACHE="${TMPDIR:-/tmp}/clang-modcache-ielts"
mkdir -p "$MOD_CACHE"

clang -O2 -fobjc-arc -fmodules-cache-path="$MOD_CACHE" \
  -framework Cocoa -framework WebKit \
  "$SCRIPT_DIR/macos_app.m" \
  -o "$APP_BUNDLE/Contents/MacOS/IELTSVocabReader"

chmod +x "$APP_BUNDLE/Contents/MacOS/IELTSVocabReader"
codesign --force --deep --sign - "$APP_BUNDLE"
codesign --verify --deep --strict "$APP_BUNDLE"

echo "Built standalone macOS app: $APP_BUNDLE"
