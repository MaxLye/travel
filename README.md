<p align="center"><img src="public/logo-192.png" width="96" alt=""></p>
<h1 align="center">Easy Travel</h1>
<p align="center">A bill-splitting site for people who travel together, which you can host yourself. See who paid, who shares each cost and who owes whom.</p>
<p align="center">English · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a></p>
<p align="center"><a href="https://ahlye.com/travel/?lang=en">Website</a> · <a href="https://ahlye.com/travel/open-source/?lang=en">Hosting guide</a> · <a href="https://ahlye.com/travel/guide/?lang=en">User guide</a> · <a href="https://travel.ahlye.com">Use the hosted version</a> · <a href="https://paypal.ahlye.com/">Donate</a></p>

<p align="center"><img src="docs/img/en-phone.webp" width="230" align="top" alt="Expenses page"> <img src="docs/img/en-add.webp" width="230" align="top" alt="Adding an expense"> <img src="docs/img/en-settle.webp" width="230" align="top" alt="Settle up page"></p>

## What it does

- **Expenses**: split evenly, by ratio or by exact amounts. Foreign money is converted at your rate, and each expense can hold receipt photos.
- **Settling up**: works out the fewest transfers and records repayments. Lock a trip when it’s over, and repayments then need the other person to confirm.
- **Kids and elders**: add family members who don’t use a phone. Their share goes to their guardian.
- **Chat**: group chat, direct messages and small groups, with photos, voice, polls, replies, pins and mentions.
- **Plan and map**: daily plans, hotels and meeting points. Each person decides whether to share their location, and for how long.
- **Works offline**: entries are kept on the phone and sent once you’re back online.
- **History**: every change shows who made it and when, and can’t be deleted.
- **Secure sign-in**: two-step verification and passkeys.
- **Three languages**: English, Simplified Chinese and Traditional Chinese. Add it to your home screen and it opens like an app.

## Install with Docker (recommended)

You need a computer, NAS or cloud server with [Docker](https://docs.docker.com/get-started/get-docker/) and at least 1 GB of memory.

**1. Download.** Get the files from [Releases](https://github.com/MaxLye/travel/releases/latest), or use these commands. On ARM machines (Raspberry Pi, some NAS boxes, Apple silicon Macs), change `amd64` to `arm64`:

```bash
mkdir easy-travel && cd easy-travel
curl -LO https://github.com/MaxLye/travel/releases/latest/download/easy-travel-amd64.tar.gz
curl -LO https://github.com/MaxLye/travel/releases/latest/download/docker-compose.yml
curl -L -o .env https://github.com/MaxLye/travel/releases/latest/download/env.example
```

**2. Load it into Docker:**

```bash
docker load -i easy-travel-amd64.tar.gz
```

**3. Set a password.** Open `.env` in a text editor and put a password of your own after `DB_PASSWORD=`, using only letters and digits.

**4. Start it:**

```bash
docker compose up -d
```

The first start takes a minute or two. Then open `http://your-server-ip:8080` and press “Sign up” to create your account.

**5. Make yourself the site admin.** A site admin can reset passwords for people who forget theirs. Replace `your-username` with the account you just created:

```bash
docker compose exec app npm run admin -- your-username
```

“Site admin” now appears in “My profile”.

### Add a domain and https

You can split bills over a plain IP address, but **browsers require** a domain name with https for passkeys, push notifications, location sharing, voice messages, offline use and adding it to the home screen as an app.

<details><summary><b>Option 1: no reverse proxy yet, get certificates automatically</b></summary>

Point your domain at the machine and make sure ports 80 and 443 can be reached from outside. In `.env`, set:

```
DOMAIN=travel.example.com
PUBLIC_URL=https://travel.example.com
TRUST_PROXY=1
APP_BIND=127.0.0.1
```

Then start it:

```bash
docker compose --profile https up -d
```

</details>

<details><summary><b>Option 2: you already have a reverse proxy (Caddy, nginx, your NAS, Cloudflare Tunnel)</b></summary>

Forward your domain to `http://127.0.0.1:8080` and turn on WebSocket support. In `.env`, set `PUBLIC_URL` and `TRUST_PROXY=1`, plus `APP_BIND=127.0.0.1` if the proxy runs on the same machine. Then run `docker compose up -d`.

There’s an nginx example in [deploy/nginx.conf](deploy/nginx.conf).

</details>

## Settings

Everything goes in `.env`. Run `docker compose up -d` after changing it. These are the common ones:

| Name | What it does | Example |
|---|---|---|
| `PUBLIC_URL` | The public address | `https://travel.example.com` |
| `TRUST_PROXY` | Set to 1 behind a reverse proxy | `1` |
| `TIMEZONE` | Time zone | `Europe/London` |
| `KEEP_PHOTOS` | How long photos are kept; `off` never deletes them | `90d`, `6m`, `1y`, `off` |
| `KEEP_CHAT` | How long chat messages are kept | `3y` |
| `CURRENCIES` | Extra currencies on top of the 23 built in | `BND:B$:2,PKR` |
| `DEFAULT_CURRENCY` | The currency chosen first for a new trip | `USD` |
| `GOOGLE_MAPS_KEY` | Only for Google Maps; leave empty for OpenStreetMap | |

`CURRENCIES` takes `code` or `code:symbol:decimals`. Don’t remove a currency people have used, and don’t change its decimals.

If a setting is wrong the app won’t start, and `docker compose logs app` names the setting. `GOOGLE_MAPS_KEY` needs the Map Tiles API turned on in Google Cloud. Browsers can see the key, so restrict it to your own address there.

## Update

Back up first. Download the new `easy-travel-amd64.tar.gz`, then run:

```bash
docker load -i easy-travel-amd64.tar.gz
docker compose up -d
```

Your data stays, and the database is updated for you.

## Back up and restore

A backup is made every day and kept for 14 days in the Docker volume `backups`. It lives on the same machine as your data, so copy it somewhere else regularly:

```bash
docker compose exec app npm run backup
docker compose cp app:/backups ./backups
```

To restore a day (use the date you want; this replaces your current data):

```bash
docker compose stop app
docker compose run --rm --no-deps -T app zcat /backups/2026-12-30/app.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"'
docker compose run --rm --no-deps -T app sh -c 'cd /backups/2026-12-30 && cp -r photos voice chat vapid.json /data/'
docker compose start app
```

Profile pictures and live locations aren’t backed up.

## Forgotten passwords

For someone else: a site admin opens “My profile → Site admin → People” and resets it. If they’ve also lost their authenticator app and backup codes, or their phone was stolen, tick “Also turn off two-step verification and remove all passkeys” there. For the admin’s own account:

```bash
docker compose exec app npm run reset-password -- your-username
```

Add `--clear-2fa` at the end if the authenticator app and backup codes are gone too.

## Other ways to install

<details><summary><b>Build the Docker image yourself</b></summary>

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
cp .env.example .env
docker compose up -d --build
```

Set `DB_PASSWORD` in `.env` before starting, as above.

</details>

<details><summary><b>Without Docker: Node 22 + MySQL 8.4</b></summary>

Create an empty database and user in MySQL and put them in `.env`. The user must be able to create triggers. If MySQL’s binary log is on (the default), set `log_bin_trust_function_creators` to 1.

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
npm ci
cp .env.example .env
npm run build
npm start
```

It listens on `127.0.0.1:3108` only. Add `HOST=0.0.0.0` to `.env` to reach it from other machines. There’s a systemd unit in [deploy/easy-travel.service](deploy/easy-travel.service). Leave out `docker compose exec app` from the commands above.

</details>

<details><summary><b>Cloudflare (Workers + D1 + R2)</b></summary>

1. Turn on R2 in the Cloudflare dashboard.
2. Create an API token with **Workers → Admin**, **Workers R2 Storage → Edit** and **D1 → Edit** for the whole account. To use your own domain, add **Workers Routes → Edit** for that domain.
3. Set `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `APP_DOMAIN` in `.env`.
4. Run `npm ci`, then `npm run cf:check` to check the token, then `npm run deploy`.

The database, storage and push keys are created for you. Make a site admin with `npm run cf:admin -- your-username --remote`. Daily backups go to `backup/` in R2.

</details>

## Development

Built with TypeScript, Vue 3 and Hono. [docs/development.md](docs/development.md) covers running it locally, how the code is laid out and the rules behind each feature. [docs/extending.md](docs/extending.md) shows how to add your own features without changing this project, so updates stay easy. Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

Found a security problem? Please read [SECURITY.md](SECURITY.md) instead of posting it publicly.

## Support this project

Easy Travel is free. If you find it useful, you can [buy me a coffee](https://paypal.ahlye.com/).

You can also try the hosted version at [travel.ahlye.com](https://travel.ahlye.com) without installing anything.

## License

[MPL-2.0](LICENSE), Copyright © 2026 MaxLye and contributors. You can use, change and host it for free. If you give others a version in which you changed our files, you must share those files under the same license. Files you add yourself can have any license, and can stay private.

This notice applies to every file here, unless the file says otherwise:

> This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.

The Google Maps logo in `src/assets` belongs to Google. Versions 1.0.0 to 1.0.2 were released under AGPL-3.0.
