## 安装 / Install

`amd64` 给一般的电脑、主机和多数 NAS；`arm64` 给树莓派、Apple 芯片的 Mac 和 ARM 的 NAS。
Use `amd64` for most PCs, servers and NAS boxes, `arm64` for Raspberry Pi, Apple silicon and ARM NAS boxes.

```bash
mkdir easy-travel && cd easy-travel
curl -LO https://github.com/MaxLye/travel/releases/latest/download/easy-travel-amd64.tar.gz
curl -LO https://github.com/MaxLye/travel/releases/latest/download/docker-compose.yml
curl -L -o .env https://github.com/MaxLye/travel/releases/latest/download/env.example
docker load -i easy-travel-amd64.tar.gz
# 在 .env 填 DB_PASSWORD / set DB_PASSWORD in .env
docker compose up -d
```

然后打开 `http://这台机器的IP:8080`。完整说明：[README](https://github.com/MaxLye/travel#readme)・[官网](https://ahlye.com/zh-cn/travel/open-source/)
Then open `http://your-server-ip:8080`. Full instructions: [README](https://github.com/MaxLye/travel/blob/main/README.en.md) · [website](https://ahlye.com/travel/open-source/)
