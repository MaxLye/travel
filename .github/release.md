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
