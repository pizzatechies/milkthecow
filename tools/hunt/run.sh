#!/usr/bin/env bash
# Temporary: starts the game in a simulated phone and says whether the phone lives.
set -uo pipefail
image='system-images;android-36;google_apis;x86_64'; sdk=$ANDROID_HOME
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH" ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"; sudo chmod a+rw /dev/kvm; ulimit -c unlimited; sudo mkdir -m 777 /mnt/cores; sudo sysctl -q -w kernel.core_pattern=/mnt/cores/core.%p kernel.core_uses_pid=0; sudo apt-get update -qq > /dev/null 2>&1; sudo apt-get install -y -q gdb 2>&1 | tail -1
yes | sdkmanager --licenses > /dev/null; sdkmanager emulator platform-tools "$image" > /dev/null
echo no | avdmanager create avd -n cow -k "$image" -d pixel_7 --force > /dev/null
emulator -avd cow -no-window -no-audio -no-boot-anim -no-snapshot -gpu ${2:-swiftshader_indirect} -memory 4096 > emulator.log 2>&1 & phone=$!
emulator -help-gpu 2>&1 | grep -v '^$' | cut -c1-100 | tail -20; sleep 15; timeout 120 adb wait-for-device; timeout 420 adb shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 2; done'; sleep 10
adb install android/app/build/outputs/apk/debug/app-debug.apk; adb logcat -c; adb logcat > log.txt 2>&1 &
adb shell am start -W -n com.pizzatechies.milkthecow/.MainActivity; t=$SECONDS; end=lived
while (( SECONDS - t < 330 )); do kill -0 $phone 2> /dev/null || { wait $phone; end="DIED after $((SECONDS - t)) s, status $?"; break; }; sleep 1; done
echo "RESULT $1: $end"
grep -E 'MARK|MainActivity' log.txt | sed -E 's/^[0-9-]+ ([0-9:]+)\.[0-9]+ .*(MARK [^"]*|Displayed|START).*/\1 \2/' | cut -c1-80 | tail -22 | sed "s/^/RESULT $1: /"
core=$(ls -S /mnt/cores 2> /dev/null | head -1)
if [ -n "$core" ]; then ls -la /mnt/cores; bin=$sdk/emulator/qemu/linux-x86_64/qemu-system-x86_64-headless; timeout 200 gdb -batch -ex 'bt 24' -ex 'info registers rip' -ex 'x/3i $rip' "$bin" /mnt/cores/$core 2>&1 | grep -v '^\[New\|^warning' | tail -40 | cut -c1-260 | sed "s/^/TRACE $1: /"; fi
