#!/usr/bin/env bash
# Builds a debug APK: web build -> Capacitor sync -> Gradle.
# Needs: Java 21, Android SDK (platform 37, build-tools 37) in $ANDROID_HOME, Node 24+ for the Capacitor CLI.
# Output: release/dreamwalkers-debug.apk
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?set ANDROID_HOME to your Android SDK}"
npm run build
npx cap sync android
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
# MIRROR=1 uses Google's copy of Maven Central (handy when Maven Central rate-limits you)
INIT=()
if [ "${MIRROR:-0}" = "1" ]; then INIT=(-I "$PWD/tools/maven-mirror.gradle"); fi
(cd android && ./gradlew assembleDebug --no-daemon -q "${INIT[@]}")
mkdir -p release
cp android/app/build/outputs/apk/debug/app-debug.apk release/dreamwalkers-debug.apk
echo "APK: release/dreamwalkers-debug.apk"
