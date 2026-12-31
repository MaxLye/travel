## New in 1.1.1

Security: we attacked the whole app ourselves, and this version closes what we found. Nobody could read or change someone else's data, but updating is recommended if your site is open to the internet.

- Guessing passwords and two-step codes is limited more strictly, and on Cloudflare the count no longer starts over after a few quiet seconds.
- One address can no longer flood the server with requests, or get around the daily upload limit by signing up again and again.
- Odd data that no browser sends is refused properly instead of causing a server error.
- Searching for a long name under "Site admin" works on Cloudflare.

Updating needs no extra steps: load the new image and run `docker compose up -d`. On Cloudflare, run `npm run deploy` as usual. If you build on this project with your own `wrangler.jsonc`, copy the `ratelimits` line into it.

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
