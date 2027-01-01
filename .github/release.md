## New in 1.2.0

- Someone lost their authenticator app and backup codes, or had their phone stolen? When a site admin resets their password under "Site admin → People", they can now also turn off two-step verification and remove all passkeys. It is never chosen by itself, the admin enters their own password first, and the change log says it was done. Before this, it needed a command on the server.
- On Cloudflare, the site stays up when Cloudflare's own request counter doesn't answer.

Updating needs no extra steps: load the new image and run `docker compose up -d`. On Cloudflare, run `npm run deploy` as usual.

Coming from 1.1.0 or older? 1.1.1 was a security update, so updating is recommended if your site is open to the internet. If you build on this project with your own `wrangler.jsonc`, copy the `ratelimits` line into it.

## Install

Use `amd64` for most PCs, servers and NAS boxes, `arm64` for Raspberry Pi, Apple silicon and ARM NAS boxes.

```bash
mkdir easy-travel && cd easy-travel
curl -LO https://github.com/MaxLye/travel/releases/latest/download/easy-travel-amd64.tar.gz
curl -LO https://github.com/MaxLye/travel/releases/latest/download/docker-compose.yml
curl -L -o .env https://github.com/MaxLye/travel/releases/latest/download/env.example
docker load -i easy-travel-amd64.tar.gz
# Set DB_PASSWORD in .env
docker compose up -d
```

Then open `http://your-server-ip:8080`. Full instructions: [README](https://github.com/MaxLye/travel#readme) · [website](https://ahlye.com/travel/open-source/)
