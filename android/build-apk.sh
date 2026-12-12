#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
out="$PWD/android/out"
keystore="${CITY_ANDROID_KEYSTORE:-$out/cozy-debug.jks}"
if [[ -z "$sdk" || ! -f "$platform" || ! -x "$tools/aapt2" ]]; then
  echo "Install Android SDK platform 35 and build-tools 35.0.0, then set ANDROID_SDK_ROOT." >&2
  exit 1
fi
if [[ -n "${CITY_ANDROID_KEYSTORE:-}" ]]; then
  : "${CITY_ANDROID_STORE_PASS:?}" "${CITY_ANDROID_KEY_PASS:?}" "${CITY_ANDROID_KEY_ALIAS:?}"
else
  export CITY_ANDROID_STORE_PASS=android CITY_ANDROID_KEY_PASS=android CITY_ANDROID_KEY_ALIAS=androiddebugkey
fi
mkdir -p "$out"/{classes,dex,assets/game}
if [[ ! -f "$keystore" && -z "${CITY_ANDROID_KEYSTORE:-}" ]]; then
  keytool -genkeypair -keystore "$keystore" -storepass android -keypass android -alias androiddebugkey \
    -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Cozy City Development'
fi
npm run build
rm -rf "$out/assets/game/assets"
cp dist/index.html "$out/assets/game/"
cp -R dist/assets "$out/assets/game/"
"$tools/aapt2" compile --dir android/res -o "$out/res.zip"
"$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
  -A "$out/assets" -o "$out/resources.apk" "$out/res.zip"
if [[ -n "${CITY_ANDROID_ECJ_JAR:-}" ]]; then
  java -jar "$CITY_ANDROID_ECJ_JAR" -source 8 -target 8 -bootclasspath "$platform" \
    -d "$out/classes" android/java/city/cozy/cafe/MainActivity.java
else
  javac --release 8 -classpath "$platform" -d "$out/classes" android/java/city/cozy/cafe/MainActivity.java
fi
find "$out/classes" -name '*.class' -print0 | xargs -0 "$tools/d8" --min-api 26 --lib "$platform" --output "$out/dex"
cp "$out/resources.apk" "$out/unsigned.apk"
(cd "$out/dex" && zip -q "$out/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "$CITY_ANDROID_KEY_ALIAS" \
  --ks-pass env:CITY_ANDROID_STORE_PASS --key-pass env:CITY_ANDROID_KEY_PASS \
  --out "$out/CozyCityCafe.apk" "$out/aligned.apk"
"$tools/apksigner" verify --verbose "$out/CozyCityCafe.apk"
