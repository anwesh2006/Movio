#!/usr/bin/env bash
# Requires JDK 17+, Node 22+, Python 3, Android platform 35 and SDK Build Tools 35.0.0.
# Creates a locally test-signed APK only. Does not publish anything.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"
: "${ANDROID_HOME:?${ANDROID_SDK_ROOT:+Set ANDROID_HOME to your SDK root.}}"
bt="${MOVIO_BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
for tool in aapt2 d8 zipalign apksigner; do test -x "$bt/$tool" || { echo "Missing: $bt/$tool" >&2; exit 1; }; done
test -r "$platform"
out="$here/android/build"; mkdir -p "$out"
w="$(mktemp -d "$out/work.XXXXXX")"; mkdir -p "$w/assets/www" "$w/compiled" "$w/classes" "$w/dex"
npm run build
for f in index.html app.mjs motion.mjs catalog.mjs engine.mjs importer.mjs style.css manifest.webmanifest icon.svg; do cp "$here/dist/$f" "$w/assets/www/$f"; done
cp android/android-shell.js "$w/assets/www/"
python3 - "$w/assets/www/index.html" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
assert s.count('<html lang="en">')==1 and s.count('<script type="module" src="app.mjs"></script>')==1
p.write_text(s.replace('<html lang="en">','<html lang="en" data-apk>').replace('<script type="module" src="app.mjs"></script>', '<script defer src="android-shell.js"></script>'))
PY
"$bt/aapt2" compile --dir android/res -o "$w/compiled/resources.zip"
"$bt/aapt2" link -o "$w/base.apk" --manifest android/AndroidManifest.xml -I "$platform" -A "$w/assets" "$w/compiled/resources.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -classpath "$platform" -encoding UTF-8 -d "$w/classes" android/src/io/github/anwesh2006/movio/MainActivity.java
java -m jdk.jartool/sun.tools.jar.Main --create --file "$w/classes.jar" -C "$w/classes" .
"$bt/d8" --release --min-api 26 --lib "$platform" --output "$w/dex" "$w/classes.jar"
python3 - "$w/base.apk" "$w/dex/classes.dex" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1],'a') as z:z.write(sys.argv[2],'classes.dex',compress_type=zipfile.ZIP_DEFLATED)
PY
"$bt/zipalign" -f -p 4 "$w/base.apk" "$w/aligned.apk"
# Standard local test key; never ship or commit the key. Production/Play signing is separate.
key="${MOVIO_TEST_KEYSTORE:-$HOME/.android/movio-test.keystore}"
if [ ! -f "$key" ]; then
  (umask 077; mkdir -p "$(dirname "$key")"; keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias movio-test -dname 'CN=Movio local Android test' -keyalg RSA -keysize 3072 -validity 3650)
fi
apk="$out/Movio-0.1.0-test.3.apk"
"$bt/apksigner" sign --ks "$key" --ks-key-alias movio-test --ks-pass pass:android --key-pass pass:android --out "$apk" "$w/aligned.apk"
"$bt/zipalign" -c -p 4 "$apk"
"$bt/apksigner" verify --verbose --print-certs "$apk"
sha256sum "$apk"
