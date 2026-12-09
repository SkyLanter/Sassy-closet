#!/usr/bin/env bash
# Run pytest, saving a timestamped junit XML so a flaky failure's name is kept.
# Two passes: out/local-tools first (not in pytest.ini testpaths), then the main
# suite with any args from the caller, so the main summary stays the last line.
set -uo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-python}"
stamp="$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p out/test-results
xml_local="out/test-results/junit-local-tools-$stamp.xml"
xml="out/test-results/junit-$stamp.xml"
"$PY" -m pytest --junitxml="$xml_local" -q out/local-tools
rc_local=$?
"$PY" -m pytest --junitxml="$xml" "$@"
rc=$?
echo "junit: $xml"
echo "junit: $xml_local"
[ "$rc" = 0 ] || exit "$rc"
exit "$rc_local"
