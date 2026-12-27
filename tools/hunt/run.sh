#!/usr/bin/env bash
# Temporary: starts the game in a simulated phone and says whether the phone lives.
set -uo pipefail
image='system-images;android-36;google_apis;x86_64'; sdk=$ANDROID_HOME
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH" ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"; sudo chmod a+rw /dev/kvm
yes | sdkmanager --licenses > /dev/null; sdkmanager emulator platform-tools "$image" > /dev/null
echo no | avdmanager create avd -n cow -k "$image" -d pixel_7 --force > /dev/null
emulator -avd cow -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 > emulator.log 2>&1 & phone=$!
sleep 15; timeout 120 adb wait-for-device; timeout 420 adb shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 2; done'; sleep 10
adb install android/app/build/outputs/apk/debug/app-debug.apk; adb logcat -c; adb logcat > log.txt 2>&1 &
adb shell am start -W -n com.pizzatechies.milkthecow/.MainActivity; t=$SECONDS; end=lived
while (( SECONDS - t < 110 )); do kill -0 $phone 2> /dev/null || { wait $phone; end="DIED after $((SECONDS - t)) s, status $?"; break; }; sleep 1; done
echo "RESULT $1: $end"; grep -o 'MARK [^"]*' log.txt | cut -c1-90 | tail -12 | sed "s/^/RESULT $1: /"; free -m | sed "s/^/RESULT $1: /"; sudo dmesg | tail -4 | sed "s/^/RESULT $1: dmesg /"
tail -8 emulator.log; tail -25 log.txt | cut -c1-260
