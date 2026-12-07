#!/usr/bin/env bash
# Build gear.rakshak.dev: both explorers under their own paths plus the landing page.
# Used by Cloudflare Workers Builds; also works locally. Output: ./dist
set -euo pipefail
cd "$(dirname "$0")/.."
# Pin pnpm: older pnpm in the build image rejects the per-app pnpm-workspace.yaml files.
PNPM="npx -y pnpm@10.28.0"
rm -rf dist && mkdir -p dist
for app in drone f35b; do
  (cd "$app" && $PNPM install --frozen-lockfile && $PNPM exec tsc --noEmit && $PNPM exec vite build --base "/$app/" --outDir "../dist/$app" --emptyOutDir)
done
cp -R site/. dist/
node scripts/write-version.mjs dist
