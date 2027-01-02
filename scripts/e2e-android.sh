#!/usr/bin/env bash
# Roda dentro do emulador do GitHub Actions (.github/workflows/e2e.yml): instala a build, roda as
# jornadas e confere o Postgres local. E2E_SCOPE=main roda só a jornada 1.
set -euo pipefail

adb install -r android/app/build/outputs/apk/release/app-release.apk

export E2E_RUN_ID="${E2E_RUN_ID:-$(date +%s)}"
mkdir -p reports
status=0
if [ "${E2E_SCOPE:-all}" = "main" ]; then
  node scripts/run-e2e.mjs --main || status=$?
  node scripts/e2e-check.mjs "$E2E_RUN_ID" 01 || status=$?
else
  node scripts/run-e2e.mjs || status=$?
  node scripts/e2e-check.mjs "$E2E_RUN_ID" 01 03 || status=$?
fi
exit "$status"
