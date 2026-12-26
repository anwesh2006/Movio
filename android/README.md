# Movio Android test pilot

This is an **installable Android app**, not a source bundle or a website shortcut. It carries the v0.1.0 pilot's 45-film catalog and the Discover, Details, My Movies, Search, Profile, and Letterboxd import flows inside the APK. It is a sideloaded test build, not a Play Store/production release.

- Android 8+ with an updated Android System WebView/Chrome that supports modern ES modules and raw Deflate streams. If the runtime is too old, the app asks you to update it.
- No Internet, photos, camera or storage permissions. Your guest record is local to this app, separate from the website. ZIP/CSV imports and JSON backup exports use Android's document picker. The official Letterboxd export help link opens your browser on request. Uninstalling or clearing storage removes local data; try synthetic movie records for pilot testing.
- No account sync, live metadata, streaming subscriptions, actual movie playback, or fabricated trailer/provider links. The pilot has known ranking/storage edge cases tracked in the GitHub issues.
- To install: download the **.apk** asset on Android, tap it, approve installation for that download app if necessary, then open **Movio**. No ZIP extraction or developer mode. Revoke the install permission afterwards if desired.

## Build and verify

Install a JDK (17+), Node (22+), Python 3, Android SDK platform 35 and build-tools 35.0.0. Set `ANDROID_HOME`, then run:

    npm test
    ./android/build.sh

The script compiles the packaged app with the official SDK, aligns it, signs it with a **test-only** private keystore under `~/.android/movio-test.keystore` and verifies the APK signature and alignment. If using a different tool layout set `MOVIO_BUILD_TOOLS`. Do not commit, distribute, or reuse this key for production. Independently built APKs will need uninstall/reinstall unless signed with the same key. To preserve local records, do not uninstall your test app without making a backup first.

Install on an attached Android test device with `adb install -r android/build/Movio-0.1.0-test.2.apk`, then run `python3 android/tests/device_smoke.py` to check package startup and Back navigation. For manual testing use the supplied synthetic CSV and the checklist in `android/tests/README.md`. Server/TMDB features are intentionally not bundled; no service worker is needed, since assets are carried inside the package.
