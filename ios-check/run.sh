#!/bin/bash
# run.sh <app> <udid> <outdir> [NAME=value for the app...]
set -x
APP=$1; U=$2; OUT=$3; shift 3
mkdir -p "$OUT"; cd "$OUT"
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
HERE=${CHECK_DIR:-$HERE}
ID=com.oooflabs.inverna
rec() { xcrun simctl io "$U" recordVideo --codec=h264 --force "$1" & REC=$!; sleep 2; }
stop() { kill -INT $REC; wait $REC; sleep 1; }
[ -n "${KEEP:-}" ] || xcrun simctl uninstall "$U" $ID || true
xcrun simctl install "$U" "$APP"
if [ -z "${KEEP:-}" ]; then rec intro.mp4; fi
(for kv in "$@"; do export "SIMCTL_CHILD_$kv"; done; xcrun simctl launch --stdout="$OUT/app.txt" --stderr="$OUT/app-err.txt" "$U" $ID)
if [ -n "${KEEP:-}" ]; then sleep 8; xcrun simctl io "$U" screenshot open.png; else
if [[ "$*" == *LOW_VOLUME* ]]; then maestro --udid "$U" test --debug-output dbg0 "$HERE/volume.yaml" | tee flow0.txt; fi
maestro --udid "$U" test --debug-output dbg1 "$HERE/onboarding.yaml" | tee flow1.txt
stop
rec end.mp4
maestro --udid "$U" test --debug-output dbg2 "$HERE/end.yaml" | tee flow2.txt
sleep 9
xcrun simctl io "$U" screenshot after-end.png
stop
fi
rec tabs.mp4
maestro --udid "$U" test --debug-output dbg3 "$HERE/tabs.yaml" | tee flow3.txt
stop
if [ -z "${KEEP:-}" ]; then
rec more.mp4
maestro --udid "$U" test --debug-output dbg4 "$HERE/more.yaml" | tee flow4.txt
stop
fi
xcrun simctl io "$U" screenshot last.png
exit 0
