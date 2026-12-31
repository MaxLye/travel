## New in 1.1.0

- You can add your own features in your own project and use this one as its core, without changing any file in here: own pages, server routes, tables, translations and more. See [Adding your own features](https://github.com/MaxLye/travel/blob/main/docs/extending.md).
- The license is now [MPL-2.0](https://github.com/MaxLye/travel/blob/main/LICENSE). You share the files of this project that you change; what you add next to them is yours. Versions 1.0.0 to 1.0.2 stay under AGPL-3.0.
- Nothing changes in the app itself, and updating needs no extra steps: load the new image and run `docker compose up -d`.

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
