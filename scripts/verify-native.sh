#!/bin/sh
# Check the local Apple Silicon debug artifacts from SETUP.md.
set -eu
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
if [ -z "${ANDROID_BUILD_TOOLS:-}" ]; then
  for candidate in "$ANDROID_HOME"/build-tools/*; do
    if [ -x "$candidate/aapt" ] && [ -x "$candidate/apksigner" ]; then
      ANDROID_BUILD_TOOLS=$candidate
    fi
  done
fi
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to a directory with aapt and apksigner}"
for app in patient partner; do
  identifier="com.medicompareglobal.$app"
  apk="apps/$app-mobile/android/app/build/outputs/apk/debug/app-debug.apk"
  if [ ! -f "$apk" ]; then echo "Build $apk first" >&2; exit 1; fi
  "$ANDROID_BUILD_TOOLS/apksigner" verify "$apk"
  metadata=$("$ANDROID_BUILD_TOOLS/aapt" dump badging "$apk")
  printf '%s\n' "$metadata" | grep -F "package: name='$identifier'" >/dev/null
  printf '%s\n' "$metadata" | grep -F "native-code: 'arm64-v8a'" >/dev/null
  manifest=$("$ANDROID_BUILD_TOOLS/aapt" dump xmltree "$apk" AndroidManifest.xml)
  if ! printf '%s\n' "$manifest" | grep -E 'android:allowBackup.*\)0x0$' >/dev/null; then
    echo "Android backup must be disabled for $app" >&2
    exit 1
  fi
  echo "OK $app Android debug APK"
  name=MediCompare
  if [ "$app" = partner ]; then name=MediComparePartner; fi
  bundle=".local/ios-build-$app/Build/Products/Debug-iphonesimulator/$name.app"
  test "$(plutil -extract CFBundleIdentifier raw "$bundle/Info.plist")" = "$identifier"
  test "$(plutil -extract NSAppTransportSecurity.NSAllowsLocalNetworking raw "$bundle/Info.plist")" = true
  lipo "$bundle/$name" -verify_arch arm64
  echo "OK $app iOS simulator bundle"
done
