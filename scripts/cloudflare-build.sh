#!/usr/bin/env bash
# Build gear.rakshak.dev: both explorers under their own paths plus the landing page.
# Used by Cloudflare Workers Builds; also works locally. Output: ./dist
set -euo pipefail
cd "$(dirname "$0")/.."
command -v pnpm >/dev/null 2>&1 || npm install -g pnpm@10
rm -rf dist && mkdir -p dist
for app in drone f35b; do
  (cd "$app" && pnpm install --frozen-lockfile && pnpm exec tsc --noEmit && pnpm exec vite build --base "/$app/" --outDir "../dist/$app" --emptyOutDir)
done
cp -R site/. dist/
node scripts/write-version.mjs dist
