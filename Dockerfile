FROM denoland/deno:bin-1.37.1@sha256:20b510f4547d0efa1284a249ad4f37a40f46f67aa97c1a33a1e99ede19665af0 AS deno
# Meteor's uWebSockets.js binary needs glibc >= 2.38.
FROM node:24.24.0-trixie@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5 AS nodebase

FROM nodebase AS build
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
USER node
WORKDIR /home/node
ENV HOME=/home/node PATH="/home/node/.meteor:${PATH}" \
    METEOR_WAREHOUSE_DIR=/home/node/.meteor METEOR_DISABLE_OPTIMISTIC_CACHING=1 \
    METEOR_NO_RELEASE_CHECK=1 METEOR_DISABLE_TELEMETRY=1 TURBO_TELEMETRY_DISABLED=1 \
    MONGOMS_DISABLE_POSTINSTALL=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PUPPETEER_SKIP_DOWNLOAD=1 \
    YARN_NPM_REGISTRY_SERVER=https://registry.npmjs.org YARN_NETWORK_CONCURRENCY=18 \
    NODE_OPTIONS=--max-old-space-size=8192 GOMAXPROCS=3 GODEBUG=http2client=0

RUN <<'BOOTSTRAP'
set -eu
test "$(uname -m)" = x86_64
test "$(node -p process.versions.node)" = 24.24.0
curl -fsSL --retry 4 --retry-all-errors https://static.meteor.com/packages-bootstrap/3.5.2/meteor-bootstrap-os.linux.x86_64.tar.gz -o meteor.tgz
echo 'e18c1c1eb1660fd054d9e6de4871edf8b0cc5d35b50e7147b3c8f54a5b489c08  meteor.tgz' | sha256sum -c -
tar -xzf meteor.tgz
rm meteor.tgz
meteor --version
BOOTSTRAP

# Preload the large Go module into a file proxy. Go still checks the project's go.sum.
RUN <<'GO_MODULE'
set -eu
version=v0.0.0-20260429010842-56ab4af42157
module=github.com/microsoft/typescript-go/@v
mkdir -p "proxy/$module"
curl -fsSL --retry 4 --retry-all-errors "https://proxy.golang.org/$module/$version.zip" -o "proxy/$module/$version.zip"
echo "9374189c3f87afb4a0f262b0fa07fb97d16ec9f065967f76c29d835f8b0d1f4b  proxy/$module/$version.zip" | sha256sum -c -
GO_MODULE
ENV GOPROXY=file:///home/node/proxy,https://proxy.golang.org

COPY --chown=node:node . ./src/
WORKDIR /home/node/src
# Recreate upstream symlinks inside Linux even when the working tree is on NTFS.
RUN <<'SOURCE'
set -eu
test ! -e ee && test ! -e apps/meteor/ee
while read -r link target; do
    mkdir -p "$(dirname "$link")"
    ln -s "$target" "$link"
done < .docker/links
test "$(cat apps/meteor/.meteor/release)" = METEOR@3.5.2
SOURCE
RUN node .yarn/releases/yarn-4.18.1.cjs install --immutable
RUN <<'PACKAGES'
set -eu
version=v0.0.0-20260429010842-56ab4af42157
module=github.com/microsoft/typescript-go/@v
for ext in mod info; do
    curl -fsSL --retry 4 --retry-all-errors --connect-timeout 15 "https://proxy.golang.org/$module/$version.$ext" -o "$HOME/proxy/$module/$version.$ext"
done
for attempt in 1 2 3; do
    if yarn build --env-mode=loose --filter=@rocket.chat/meteor... --concurrency=3 2>&1 | tee /tmp/packages.log; then
        exit 0
    fi
    grep -Eq 'TLS handshake timeout|connection reset by peer|i/o timeout|Bad Gateway|unexpected EOF' /tmp/packages.log || exit 1
done
exit 1
PACKAGES

WORKDIR /home/node/src/apps/meteor
ENV BABEL_ENV=production
RUN yarn build:client
RUN <<'METEOR'
set -eu
for attempt in 1 2 3 4; do
    if meteor build --server-only --directory /tmp/dist 2>&1 | tee /tmp/meteor.log; then
        exit 0
    fi
    grep -Eq 'ECONNRESET|ETIMEDOUT|EAI_AGAIN|before secure TLS|socket hang up|Bad Gateway|Unexpected end of (file|archive)' /tmp/meteor.log || exit 1
    sleep "$((attempt * 3))"
done
exit 1
METEOR

WORKDIR /tmp/dist/bundle/programs/server
ENV NODE_ENV=production
ENV npm_config_fetch_retries=6 npm_config_fetch_retry_mintimeout=2500 npm_config_fetch_retry_maxtimeout=15000 \
    npm_config_fetch_timeout=60000 npm_config_maxsockets=6
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    npm install --omit=dev --no-audit --no-fund --prefer-offline
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    cd npm/node_modules/isolated-vm && npm install --omit=dev --no-audit --no-fund --prefer-offline && \
    node -e "require('./')"

WORKDIR /tmp/dist
RUN <<'BUNDLE'
set -eu
server=bundle/programs/server
for name in abac federation-matrix license media-calls network-broker omni-core-ee omnichannel-services pdf-worker presence xmpp-server; do
    test ! -e "$server/npm/node_modules/@rocket.chat/$name"
done
test -s "$server/assets/app/vite-manifest.json"
node -e 'require("./bundle/programs/server/npm/node_modules/promise.allsettled")'
cp /home/node/src/LICENSE bundle/LICENSE
mkdir /tmp/release
packages="$server/npm/node_modules/@rocket.chat"
tar --exclude='*.d.ts' --exclude='*.js.map' --exclude='*.mjs.map' --exclude='*.d.ts.map' \
    --exclude="$server/npm/node_modules/typescript" --exclude="$server/npm/node_modules/@typescript" \
    --exclude="$server/npm/node_modules/@rocket.chat/fuselage/test" --exclude="$server/npm/node_modules/@rocket.chat/i18n/src" \
    --exclude="$packages/apps/tests" --exclude="$packages/apps-engine/tests" \
    --exclude="$packages/apps/base-runtime/src/*/tests" --exclude="$packages/apps/base-runtime/dist/*/tests" \
    --exclude="$packages/api-client/__tests__" --exclude="$packages/ddp-client/__tests__" --exclude="$packages/jwt/__tests__" \
    --exclude="$packages/message-parser/tests" --exclude="$packages/server-fetch/tests" \
    --exclude="$packages/core-services/tests" --exclude="$packages/ui-client/tests" \
    -cf - bundle | tar -xf - -C /tmp/release
# Meteor loads only the maps listed in program.json at startup.
node <<'MAPS'
const fs = require('node:fs');
const dir = 'bundle/programs/server/';
const maps = require('./' + dir + 'program.json').load.map(item => item.sourceMap).filter(Boolean);
if (!maps.length) throw new Error('No Meteor source maps');
for (const name of maps) {
  if (name.includes('..') || name.startsWith('/')) throw new Error('Invalid map path');
  const output = '/tmp/release/' + dir + name;
  fs.mkdirSync(require('node:path').dirname(output), { recursive: true });
  fs.copyFileSync(dir + name, output);
}
MAPS
node --test /home/node/src/scripts/release-bundle.test.mjs
node /home/node/src/scripts/release-bundle.mjs
BUNDLE

FROM nodebase AS server
ARG FOSS_RELEASE=9.1.0-r18
LABEL org.opencontainers.image.title="Rocket.Chat FOSS" \
      org.opencontainers.image.version="${FOSS_RELEASE}" \
      org.opencontainers.image.base.revision="e206626ed35f1f72b23fc00418ae5054187b3340"
COPY --from=deno /deno /usr/local/bin/deno
ENV DEPLOY_METHOD=docker NODE_ENV=production HOME=/tmp PORT=3000 FOSS_RELEASE="${FOSS_RELEASE}" \
    RC_DISABLE_STATISTICS_REPORTING=true Accounts_AvatarStorePath=/app/uploads
RUN mkdir -p /app/uploads && chown node:node /app/uploads
COPY --from=build /tmp/release/bundle/ /app/bundle/
USER node
WORKDIR /app/bundle
RUN <<'CHECK'
set -eu
size=$(du -sb /app/bundle | cut -f1)
echo "Release bundle: $size bytes"
test "$size" -lt 800000000
test -s main.js
test -s LICENSE
test -s programs/server/assets/app/vite-manifest.json
test "$(node -p process.versions.node)" = 24.24.0
cd programs/server/npm/node_modules
node -e 'for (const name of ["ws", "isolated-vm", "sodium-native", "sharp", "promise.allsettled"]) require("./" + name)'
node -e 'const uws = require("./meteor/ddp-server/node_modules/uWebSockets.js"); require("node:assert/strict").equal(typeof uws.App, "function")'
CHECK
EXPOSE 3000
CMD ["node", "main.js"]
