# Rocket.Chat FOSS 9.1.0-r25

**English** · [Русский](README.ru.md)

This build of [Rocket.Chat 9.1.0](https://github.com/RocketChat/Rocket.Chat/tree/e206626ed35f1f72b23fc00418ae5054187b3340) includes changes to the web interface, Russian translations, and the user presence service. It runs without Enterprise modules. Manual Rocket.Chat Cloud registration through `cloud.manualRegister` is disabled. Local installation does not require Cloud registration.

The [Dockerfile](Dockerfile) builds the server and web client. [Docker Compose](compose.yaml) runs one Rocket.Chat instance and MongoDB 8.0.40 with a single-node replica set named `rs0`.

| Task | Start here |
| --- | --- |
| Install from source | [Requirements](#requirements) and [build instructions](#1-build-rocketchat-and-pull-the-mongodb-image) |
| Deploy offline | [Prepare an archive](#prepare-an-archive-for-offline-installation) or [install from an existing archive](#install-from-an-archive) |
| Upgrade an existing server | [Upgrade from r24](#upgrade-from-r24) |
| Check a running server | [Verify the installation](#4-verify-the-installation) and review [deployment settings](#deployment-settings) |
| Compare releases | [Changes and compatibility](#changes-and-compatibility) |

> **Before you start.** This configuration runs MongoDB without authentication on an internal Docker network. Use a trusted host. Before deploying to production, enable MongoDB authentication, restrict access to the database network, and configure backups.

## Requirements

- Docker with BuildKit and a version of Docker Compose that supports `start_interval` and `up --wait`. The target platform is `linux/amd64`. On Windows, use Docker Desktop with WSL 2 in Linux container mode.
- For the build, we recommend allocating 16 GiB of RAM to Docker and at least 30 GiB of disk space for images and cache.
- The build host needs access to Docker Hub, npm, the Meteor servers, `releases.rocket.chat`, and `proxy.golang.org`. The image build installs Node.js, Yarn, and Meteor.

## 1. Build Rocket.Chat and pull the MongoDB image

Run these commands from the repository root, alongside `Dockerfile` and `compose.yaml`. Keep hidden files and directories in the build context, including `.yarn`, `.yarnrc.yml`, `.docker/links`, and `apps/meteor/.meteor`.

```sh
docker compose config --quiet
docker build --platform linux/amd64 --progress plain --tag local/rocketchat-foss:9.1.0-r25 .
docker compose pull mongo
```

The build checks for required binaries, runs packaging tests, and loads `ws`, `isolated-vm`, `sodium-native`, `sharp`, `promise.allsettled`, and `uWebSockets.js` as the `node` user. The final image limits `/app/bundle` to 800,000,000 bytes as measured by `du -sb`, counting hard links once. Identical files with matching permissions and ownership share hard links. When changing platforms or dependencies, review the binaries in `scripts/release-bundle.mjs` and reassess the size limit. Rebuild the image after changing the source.

To run the chat server on this machine, [configure the workspace URL](#2-configure-the-workspace-url). To transfer the images to another host, [prepare an archive](#prepare-an-archive-for-offline-installation).

## 2. Configure the workspace URL

By default, the chat is available only on the server at [http://127.0.0.1:3000](http://127.0.0.1:3000). This setup needs no additional configuration.

If the port is in use, add both lines below to a file named `.env` next to `compose.yaml`.

```dotenv
HTTP_PORT=3100
ROOT_URL=http://127.0.0.1:3100
```

For network access, configure a reverse proxy on the same host with HTTPS and WebSocket support. Forward requests to `127.0.0.1` on the port specified by `HTTP_PORT` (default `3000`). In `.env`, set the external URL without a trailing slash, for example `ROOT_URL=https://chat.example.org`.

## 3. Start the server and create the administrator

In the directory containing `compose.yaml`, run the commands for your shell. On first startup with an empty database, the server creates the `admin` account with the email address and password you provide. The setup wizard and self-registration are disabled.

**PowerShell 7**

```powershell
$env:RC_FIRST_ADMIN_EMAIL = Read-Host "Administrator email"
$env:RC_FIRST_ADMIN_PASSWORD = Read-Host "Administrator password" -MaskInput
docker compose up -d --wait --wait-timeout 300 --pull never
```

**Bash**

```bash
read -r -p "Administrator email: " RC_FIRST_ADMIN_EMAIL
read -r -s -p "Administrator password: " RC_FIRST_ADMIN_PASSWORD
echo
export RC_FIRST_ADMIN_EMAIL RC_FIRST_ADMIN_PASSWORD
docker compose up -d --wait --wait-timeout 300 --pull never
```

Open the address in `ROOT_URL`, sign in as `admin`, and check that you can access the administration panel. Changing the environment variables on a subsequent startup does not reset the existing account's password.

### Remove the initial password from the environment

Anyone with Docker access can read the password while it remains in the container environment. After signing in successfully, clear the variables in the same terminal.

**PowerShell 7**

```powershell
Remove-Item Env:RC_FIRST_ADMIN_EMAIL, Env:RC_FIRST_ADMIN_PASSWORD
```

**Bash**

```bash
unset RC_FIRST_ADMIN_EMAIL RC_FIRST_ADMIN_PASSWORD
```

Recreate the chat container without the initial credentials and sign in again as `admin`.

```sh
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 300 --pull never chat
```

## 4. Verify the installation

```sh
docker compose ps -a
docker compose exec -T mongo mongosh --quiet --eval "db.hello().isWritablePrimary"
docker compose exec -T chat node -e "fetch('http://127.0.0.1:3000/api/info').then(r=>r.json()).then(i=>console.log(i.version, i.fossBuild, i.workspaceUrl))"
```

- Both `mongo` and `chat` should be `healthy`. The `mongo-init` service exits with code `0` after configuring `rs0`.
- MongoDB should return `true`.
- The last command requires no authentication. It prints the shortened Rocket.Chat version (`9.1`), the FOSS release (`9.1.0-r25`), and the workspace URL. Check `fossBuild` for the exact release and compare the URL to `ROOT_URL`.
- Compose checks `/readyz` and `/api/info`. An unavailable MongoDB instance, high load, or a URL or release mismatch can cause failures. Three consecutive failures mark the container as `unhealthy`. Use `/readyz` for readiness checks on the reverse proxy.

If startup fails, inspect the logs with `docker compose logs --tail 80 chat mongo-init mongo`.

## Prepare an archive for offline installation

On the build host, tag the MongoDB image locally and save both images in one archive.

```sh
docker image tag mongo@sha256:409c6c0c62512e19f2b24460e17d5114ed147d555ef4b782d72c902cb816c81c local/rocketchat-mongo:8.0.40
docker image save --output rocketchat-9.1.0-r25.tar local/rocketchat-foss:9.1.0-r25 local/rocketchat-mongo:8.0.40
```

## Install from an archive

Place `rocketchat-9.1.0-r25.tar` and `compose.yaml` in the same directory on the server. Compare the SHA-256 checksums of both files with the release checksums or the values from the build host. Use `sha256sum` on Linux or `Get-FileHash` in PowerShell. Load the images on the server.

```sh
docker image load --input rocketchat-9.1.0-r25.tar
```

For a new installation, specify the local MongoDB image in `.env` next to `compose.yaml`.

```dotenv
MONGO_IMAGE=local/rocketchat-mongo:8.0.40
```

Continue with [workspace URL configuration](#2-configure-the-workspace-url).

## Upgrade from r24

1. Back up MongoDB, uploaded files, the active `compose.yaml`, and `.env`. Keep the r24 image for rollback.
2. Build the r25 image or [load it from an archive](#install-from-an-archive) in a separate directory.
3. In the active `compose.yaml`, change only `services.chat.image` to `local/rocketchat-foss:9.1.0-r25`. Keep the project name, volumes, and MongoDB connection settings.

If MongoDB is already running and `healthy`, run the following commands in the active project directory. They update only the chat service. You can leave the initial administrator credentials unset.

```sh
docker compose config --quiet
docker compose up -d --no-deps --wait --wait-timeout 300 --pull never chat
```

[Verify the installation](#4-verify-the-installation). Check that you can sign in, open existing messages and attachments, send and receive a new message, and see another user's status change.

## Deployment settings

### Data and accounts

- Administrators create accounts. Email notifications, email-based two-factor authentication, Livechat, and federation are disabled by default.
- The `mongo-data`, `mongo-config`, and `uploads` volumes store MongoDB data and uploaded files.
- Run `docker compose stop` to stop the services and `docker compose up -d --wait --wait-timeout 300 --pull never` to start them again. Running `docker compose down -v` deletes the volumes.

### User presence

- The presence service supports a single Rocket.Chat process. Run one replica of `chat`.
- When the web client automatically marks a user as away, the first activity restores their online status. The client preserves manually selected statuses. After reconnecting, it requests fresh statuses for visible users and subscribes to updates.
- The presence panel shows the current DDP connection count and the peak since the last statistics reset or server start. The peak does not limit connections.
- The setting that disables presence broadcasts under **Troubleshooting** persists across restarts. To re-enable broadcasts from the presence panel or via `POST /api/v1/presence.enableBroadcast`, you need `manage-user-status` and permission to change that setting. If `OVERWRITE_SETTING_Troubleshoot_Disable_Presence_Broadcast=true` enforces the setting, update the server configuration first.

### Mentions and avatars

- When a message mentions someone outside the room, the author can dismiss the prompt, invite that person, or send them a link in a direct message. The server verifies authorship, membership, and permissions. Only `POST /api/apps/ui.interaction/mention-core` handles these actions. App installation remains disabled.
- If the external avatar provider (`Accounts_AvatarExternalProviderUrl`) is unavailable or returns an error, the server displays the user's initials. This fallback is not cached, so the next request retries the provider.

### File uploads through the API

Supply a nonempty `filename` for each binary part of a `multipart/form-data` request. A missing or empty filename returns HTTP 400 with `errorType: error-invalid-name`. This applies to room uploads and form uploads such as custom emoji. Text fields and forms that omit an optional file do not require `filename`. The web client provides a filename when pasting a screenshot from the clipboard.

## Changes and compatibility

On first startup with an empty database, REST routes use the default limits until the database settings are available. In r25, changing the default REST API request count or time interval takes effect immediately. Each route that uses the default starts a new counting window. Routes with their own limits keep their counters. Check `X-RateLimit-Limit` and `X-RateLimit-Remaining` on a request subject to the limit. The defaults remain 10 requests per 60 seconds per IP address and endpoint.

In r24, the player stops video requests when it leaves the message list. The server skips file reads for HEAD and aligns long reads to the stored GridFS chunk size. It uses available video duration and server load to pace playback. Concurrent viewers may share identical reads of an authorized file version for up to 250 ms. Requests for the same preview share one decode, cancelled when the last viewer leaves. Preview files use a new cache key and are regenerated on demand. Removing an upload by ID also removes its new local previews on a best-effort basis. GridFS and attachment formats are unchanged. No migration is required.

In r23, the server reads large videos and long HTTP ranges from GridFS in blocks of up to 255 KiB. It waits for the response buffer to drain before reading more and finishes only the pending read if the viewer disconnects. Each server process spaces large video playback reads 16 ms apart, allowing up to 15.6 MiB/s across those streams. Explicit file downloads bypass this queue. During buffering, the web player keeps its position and avoids restarting the download unless the URL is known to have expired. The GridFS and attachment formats are unchanged. No migration is required.

In r22, the web client requests a preview after a video stays in view for 350 ms. This skips brief appearances while the message list measures its rows. The player uses `preload="none"` until playback. On the first `GET /video-preview/<id>/<name>` request, the server checks attachment access and creates a WebP image up to 400 × 300 pixels. It selects a frame about 20% into the video or near the beginning if the duration is unknown. Every subsequent request repeats the access check.

Previews support regular video uploads stored in GridFS and FileSystem. Encrypted and external attachments are skipped. The player remains available if a format is unsupported or generation exceeds its limits. Playback depends on browser codec support. The image includes [FFmpeg and ffprobe 7.1.6](https://ffmpeg.org/releases/ffmpeg-7.1.6.tar.xz) with H.264, HEVC, VP8, VP9, and AV1 support. See the [Dockerfile](Dockerfile) for build flags.

Each server process handles one video at a time and combines concurrent requests for the same file. Each job has a 10-second limit and reads up to 64 blocks of 255 KiB. The cache in `/app/uploads/.video-previews` holds up to 4,096 images of up to 128 KiB each. Protect it like the original uploads. After message deletion the cached image can remain on disk until eviction. To clear all previews, stop the chat service and remove just this directory. The server regenerates previews on demand. The database schema, message format, and original files are unchanged.

In r21, Rocket.Chat reads only the GridFS chunks needed for a requested byte range when a client seeks through a video or audio file. It closes the cursor if the client disconnects. Existing attachments require no migration.

In r20, resizing the window in WebKit no longer causes the message area to grow beyond the viewport. The root element can shrink vertically, keeping the message box in view.

In r19, `/mute` stops after notifying the user about an unknown username. The web client batches repeated message row resizes until the next frame using a [local patch](.yarn/patches/virtua-npm-0.49.3-chat-row-resize.patch) for `virtua` 0.49.3. When upgrading the library, run the scrolling tests in Chrome, Firefox, and WebKit to determine whether the patch is still necessary.

In r18, KaTeX was upgraded to 0.19.1. Protected file links use `jose`, metrics use `@prometheus-io/client`, and traces use `@opentelemetry/sdk-trace`. The build removes direct dependencies on `nats` and `@slack/rtm-api`. It retains Meteor 3.5.2, MongoDB 8.0.40, MongoDB driver 6.16.0, and BSON 6.10.4. The build and runtime use Node.js 24.24.0 LTS and Debian 13 (Trixie).

To compare the full sizes of two local images on the same Docker Engine, run `docker image inspect --format '{{.RepoTags}} {{.Size}}' local/rocketchat-foss:9.1.0-r24 local/rocketchat-foss:9.1.0-r25`. Each image's reported size includes shared layers.

### Compatibility with r17

- File links retain HS256, a one-hour lifetime, the same audience, and the file and room bindings. For secrets with an even number of hexadecimal digits, signing and verification both use decoded bytes. In r17, only verification did this, causing some links to fail. Keep the existing secret when upgrading or rolling back.
- The monolithic build uses a local event broker. Leave `TRANSPORTER` unset. This image does not include a separate NATS transport.
- Slack Bridge supports Socket Mode through Bolt. The legacy RTM client has been removed. If RTM was previously selected, `SlackBridge_UseLegacy` blocks the connection. The old API token is hidden and unused. To configure Socket Mode, clear the flag and provide the bot token, app token, and signing secret. For multiple workspaces, keep the entries in all three fields in the same order. When downloading private attachments, the bridge sends the bot token only to `https://files.slack.com`.
- Prometheus settings, application metric names, and three additional garbage collection counters are preserved. Resets use the public registry method. Two new Node.js metrics track event loop activity. Set `TRACING_ENABLED` to enable tracing as before. The SDK retains its dependency on `@opentelemetry/sdk-trace-base` for compatibility.

See [LICENSE](LICENSE) for distribution terms.
