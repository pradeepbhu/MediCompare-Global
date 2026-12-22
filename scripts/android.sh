#!/bin/sh
# Run the local debug client on a booted Android emulator.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  patient) port=8081 ;;
  partner) port=8082 ;;
  both) sh scripts/android.sh patient; exec sh scripts/android.sh partner ;;
  *) echo "Choose patient, partner or both" >&2; exit 2 ;;
esac
app=$1
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
adb="$ANDROID_HOME/platform-tools/adb"
if [ ! -x "$adb" ]; then adb=adb; fi
serial=${ANDROID_SERIAL:-}
if [ -z "$serial" ]; then
  serial=$("$adb" devices | awk '/^emulator-[0-9]+[[:space:]]+device$/ {print $1}')
fi
if ! printf '%s' "$serial" | grep -Eq '^emulator-[0-9]+$' || [ "$(printf '%s' "$serial" | wc -l)" -ne 0 ]; then
  echo "Start one emulator in Android Studio, or set ANDROID_SERIAL to its emulator ID." >&2
  exit 1
fi
device() { "$adb" -s "$serial" "$@"; }
if [ "$(device shell getprop sys.boot_completed | tr -d '\r')" != 1 ]; then
  echo "Wait for the Android emulator to finish booting." >&2; exit 1
fi
cd "apps/$app-mobile"
export EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1
package=com.medicompareglobal.$app
apk=android/app/build/outputs/apk/debug/app-debug.apk
if [ ! -f "$apk" ] || [ "${REBUILD_ANDROID:-0}" = 1 ]; then
  if [ ! -x android/gradlew ]; then
    echo "Generate the local Android project first. See SETUP.md." >&2; exit 1
  fi
  (cd android && ./gradlew :app:assembleDebug --offline --max-workers=2 -PreactNativeArchitectures="$(device shell getprop ro.product.cpu.abi | tr -d '\r')")
fi
metro_ready() { curl -fsS --max-time 2 "http://127.0.0.1:$port/status" 2>/dev/null | grep -q 'packager-status:running'; }
if ! metro_ready; then
  mkdir -p ../../.local
  log="../../.local/metro-$app.log"
  nohup ./node_modules/.bin/expo start --dev-client --localhost --port "$port" </dev/null >"$log" 2>&1 &
  pid=$!
  for attempt in $(seq 1 45); do
    if metro_ready; then break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if ! metro_ready; then echo "Metro unavailable. See $log" >&2; exit 1; fi
fi
for p in 4000 "$port"; do
  if ! device reverse --list | grep -q " tcp:$p tcp:$p"; then
    device reverse --no-rebind "tcp:$p" "tcp:$p"
  fi
done
if [ "${REBUILD_ANDROID:-0}" = 1 ] || ! device shell pm path "$package" | grep -q '^package:'; then
  device install -r "$apk"
fi
device shell am start -W -a android.intent.action.VIEW -d "medicompare-$app://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A$port" "$package"
