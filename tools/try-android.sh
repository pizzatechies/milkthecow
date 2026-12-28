#!/usr/bin/env bash
# Installs the APK on a simulated phone, taps through to the first cow and takes pictures.
set -euo pipefail
apk=$1
debug=$2
id=com.pizzatechies.milkthecow
image='system-images;android-36;google_apis;x86_64'
sdk=$ANDROID_HOME
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH"

# Both tools must agree on where simulated phones live; left alone, they can differ.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME" shots
phone=
finish() {
  kill -0 "$phone" 2> /dev/null || echo 'The simulated phone itself has stopped.'
  tail -20 emulator.log
  cp emulator.log shots/
  tail -40 shots/as-it-went.txt 2> /dev/null || true
}
trap finish EXIT

sudo chmod a+rw /dev/kvm
yes | sdkmanager --licenses > /dev/null || true
sdkmanager emulator platform-tools "$image" > /dev/null
echo no | avdmanager create avd -n cow -k "$image" -d pixel_7 --force > /dev/null
# The newer of the simulator's software graphics engines. The old one, swiftshader_indirect, now and then crashes inside
# code it has written itself, and takes the whole simulated phone with it.
emulator -avd cow -no-window -no-audio -no-boot-anim -no-snapshot -gpu swangle_indirect -memory 4096 > emulator.log 2>&1 &
phone=$!
sleep 15
kill -0 "$phone" || { echo 'The simulated phone stopped as it started.'; exit 1; }
timeout 120 adb wait-for-device
timeout 420 adb shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 2; done'
sleep 10

snap() { adb exec-out screencap -p > "shots/$1.png"; }
adb install "$apk"
# Android's one-time "Viewing full screen" notice would swallow the taps below.
adb shell settings put secure immersive_mode_confirmations confirmed
adb logcat -c
adb logcat > shots/as-it-went.txt 2>&1 &      # kept outside the phone, in case it stops
adb shell am start -W -n "$id/.MainActivity"
for n in 1 2 3 4 5 6; do sleep 1.5; snap "0-splash-$n"; done; sleep 35; snap 1-title
read -r w h < <(adb shell wm size | sed -E 's/.* ([0-9]+)x([0-9]+).*/\2 \1/') # sideways
adb shell input tap $((w * 21 / 100)) $((h * 90 / 100)); sleep 6; snap 2-day
adb shell input tap $((w * 34 / 100)) $((h * 63 / 100)); sleep 30
adb shell input swipe $((w * 13 / 100)) $((h * 84 / 100)) $((w * 13 / 100)) $((h * 84 / 100)) 2500 & sleep 1.2; snap 3-cow; wait $!
adb shell pidof "$id"
adb logcat -d > shots/log.txt
if grep "FATAL EXCEPTION" shots/log.txt; then exit 1; fi

# The same game in a debug build, which can say what went wrong.
adb shell am force-stop "$id"
adb install -r "$debug"
adb shell am start -W -n "$id/.MainActivity"
sleep 30
node tools/ask-android.js && ok=yes || ok=no
snap 4-milking
[ $ok = yes ]
