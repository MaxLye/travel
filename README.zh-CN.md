<p align="center"><img src="public/logo-192.png" width="96" alt=""></p>
<h1 align="center">同行账 Easy Travel</h1>
<p align="center">给一起旅行的人用的分账网站，可以自己架设。谁先付了钱、谁一起分、最后谁该还谁，打开就看得到。</p>
<p align="center"><a href="README.md">English</a> · 简体中文 · <a href="README.zh-TW.md">繁體中文</a></p>
<p align="center"><a href="https://ahlye.com/zh-cn/travel/">官网介绍</a> · <a href="https://ahlye.com/zh-cn/travel/open-source/">架设说明</a> · <a href="https://ahlye.com/zh-cn/travel/guide/">使用指南</a> · <a href="https://travel.ahlye.com">直接使用线上版</a> · <a href="https://paypal.ahlye.com/">捐款支持</a></p>

<p align="center"><img src="docs/img/zh-cn-phone.webp" width="230" align="top" alt="账目页"> <img src="docs/img/zh-cn-add.webp" width="230" align="top" alt="记一笔账"> <img src="docs/img/zh-cn-settle.webp" width="230" align="top" alt="结算页"></p>

## 有什么功能

- **记账与分账**：平均分、按比例、按实际金额分；外币照汇率换算；每笔账可以放收据照片。
- **结算**：算出转账次数最少的还法，登记还款。旅行结束后可以锁团，还款要对方确认。
- **小孩和长辈**：没有手机的家人加成代管成员，应付的钱算在监护人那里。
- **聊天**：群聊、私讯、小群，可以传图片和录音、投票、回复、钉选、@人。
- **行程与地图**：每天的安排、酒店和集合点；自己决定要不要分享位置、分享多久。
- **没有网络也能记**：先存在手机里，连上后自动送出。
- **改动都有记录**：谁在什么时候改了什么都看得到，不能删除。
- **登录安全**：两步验证和 passkey。
- **三种语言**：简体中文、繁体中文、英文。可以放到手机主画面，像 app 一样打开。

## 安装（Docker，建议用这个）

需要一台装了 [Docker](https://docs.docker.com/get-started/get-docker/) 的电脑、NAS 或云端主机，至少 1 GB 记忆体。

**1. 下载。** 到 [Releases](https://github.com/MaxLye/travel/releases/latest) 下载，或直接用指令。ARM 的机器（树莓派、部分 NAS、Apple 芯片的 Mac）把 `amd64` 换成 `arm64`：

```bash
mkdir easy-travel && cd easy-travel
curl -LO https://github.com/MaxLye/travel/releases/latest/download/easy-travel-amd64.tar.gz
curl -LO https://github.com/MaxLye/travel/releases/latest/download/docker-compose.yml
curl -L -o .env https://github.com/MaxLye/travel/releases/latest/download/env.example
```

**2. 放进 Docker：**

```bash
docker load -i easy-travel-amd64.tar.gz
```

**3. 设定密码。** 用文字编辑器打开 `.env`，在 `DB_PASSWORD=` 后面填一组自己的密码，只用英文字母和数字。

**4. 启动：**

```bash
docker compose up -d
```

第一次要等一两分钟。之后打开 `http://这台机器的IP:8080`，按「注册」建立自己的账号。

**5. 把自己设成站长。** 站长可以帮忘记密码的人重设，`你的账号` 换成刚才注册的账号：

```bash
docker compose exec app npm run admin -- 你的账号
```

登录后在「我的资料」就会看到「站长设定」。

### 加上网域和 https

只用 IP 打开也能记账，但是**浏览器规定**要有网域和 https，才能用 passkey、推播通知、分享位置、录音、离线使用，以及放到主画面当 app。

<details><summary><b>做法一：没有反向代理，让它自动申请凭证</b></summary>

先把网域指到这台机器，并确认外面连得到 80 和 443。在 `.env` 填：

```
DOMAIN=travel.example.com
PUBLIC_URL=https://travel.example.com
TRUST_PROXY=1
APP_BIND=127.0.0.1
```

再启动：

```bash
docker compose --profile https up -d
```

</details>

<details><summary><b>做法二：已经有反向代理（Caddy、nginx、NAS 内建的、Cloudflare Tunnel）</b></summary>

把网域转到 `http://127.0.0.1:8080`，记得打开 WebSocket。在 `.env` 填 `PUBLIC_URL`、`TRUST_PROXY=1`，反向代理在同一台机器的话再填 `APP_BIND=127.0.0.1`，然后执行 `docker compose up -d`。

nginx 的例子在 [deploy/nginx.conf](deploy/nginx.conf)。

</details>

## 设定

全部写在 `.env`，改完执行 `docker compose up -d`。每一项的说明在 [.env.example](.env.example)，常用的是这些：

| 名称 | 用来做什么 | 例子 |
|---|---|---|
| `PUBLIC_URL` | 对外的网址 | `https://travel.example.com` |
| `TRUST_PROXY` | 前面有反向代理时填 1 | `1` |
| `TIMEZONE` | 时区 | `Asia/Taipei` |
| `KEEP_PHOTOS` | 图片保留多久，`off` 是永远不删 | `90d`、`6m`、`1y`、`off` |
| `KEEP_CHAT` | 聊天记录保留多久 | `3y` |
| `CURRENCIES` | 多加的币别，内建已有 23 种 | `BND:B$:2,PKR` |
| `DEFAULT_CURRENCY` | 建团时先选好的币别 | `USD` |
| `GOOGLE_MAPS_KEY` | 用 Google 地图才需要，留空用 OpenStreetMap | |

写错的话不会启动，`docker compose logs app` 会说是哪一项。已经用过的币别不要拿掉，也不要改它的小数位数。

`GOOGLE_MAPS_KEY` 要在 Google Cloud 开通 Map Tiles API。这个金钥会送到浏览器，所以一定要在 Google 后台限制只有你的网址能用。

## 更新

更新前先备份。下载新版的 `easy-travel-amd64.tar.gz`，再执行：

```bash
docker load -i easy-travel-amd64.tar.gz
docker compose up -d
```

资料会留着，资料表也会自动更新。

## 备份与还原

每天自动备份一次，保留 14 天，放在 Docker 的 `backups` 里。备份跟资料在同一台机器上，机器坏了会一起不见，所以请定期复制到别的地方：

```bash
docker compose exec app npm run backup
docker compose cp app:/backups ./backups
```

还原某一天的备份（日期换成要的那天，会盖掉现在的资料）：

```bash
docker compose stop app
docker compose run --rm --no-deps -T app zcat /backups/2026-12-30/app.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"'
docker compose run --rm --no-deps -T app sh -c 'cd /backups/2026-12-30 && cp -r photos voice chat vapid.json /data/'
docker compose start app
```

头像和即时位置不会备份。

## 忘记密码

别人忘记：站长到「我的资料 → 站长设定 → 用户」帮对方重设。对方的验证器和备用码也都不见，或手机被偷时，在那里勾选「同时关掉两步验证，并移除所有 passkey」。站长自己忘记：

```bash
docker compose exec app npm run reset-password -- 你的账号
```

验证器和备用码也不见的话，最后再加 `--clear-2fa`。

## 其他安装方式

<details><summary><b>自己建置 Docker 映像</b></summary>

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
cp .env.example .env
docker compose up -d --build
```

启动前一样要先在 `.env` 填 `DB_PASSWORD`。

</details>

<details><summary><b>不用 Docker：Node 22 + MySQL 8.4</b></summary>

先在 MySQL 建一个空的资料库和账号，写进 `.env`。这个账号要能建立 trigger；MySQL 有开 binlog 的话（预设有开），要把 `log_bin_trust_function_creators` 设成 1。

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
npm ci
cp .env.example .env
npm run build
npm start
```

预设只开在 `127.0.0.1:3108`，要给别的机器连就在 `.env` 加 `HOST=0.0.0.0`。systemd 的服务档在 [deploy/easy-travel.service](deploy/easy-travel.service)。上面指令里的 `docker compose exec app` 都不用写。

</details>

<details><summary><b>Cloudflare（Workers + D1 + R2）</b></summary>

1. 在 Cloudflare 后台开通 R2。
2. 建立 API Token：整个账号给 **Workers → Admin**、**Workers R2 Storage → Edit**、**D1 → Edit**；要用自己的网域，再给那个网域 **Workers Routes → Edit**。
3. 在 `.env` 填 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 `APP_DOMAIN`。
4. 执行 `npm ci`，再执行 `npm run cf:check` 看 Token 对不对，最后执行 `npm run deploy`。

资料库、储存空间和推播金钥会自动建立。设站长用 `npm run cf:admin -- 你的账号 --remote`。每天的备份存在 R2 的 `backup/`。

</details>

## 开发

TypeScript、Vue 3、Hono。怎么在自己的电脑跑、程式怎么分、每个功能的规则，写在 [docs/development.md](docs/development.md)（英文）。想加自己的功能又不改这个专案，让以后更新一样容易，做法在 [docs/extending.md](docs/extending.md)（英文）。欢迎开 issue 和 pull request，见 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。

发现安全问题请看 [SECURITY.md](SECURITY.md)，不要公开贴出来。

## 支持这个专案

同行账是免费的。觉得好用的话，可以[请我喝杯咖啡](https://paypal.ahlye.com/)。

也可以先到 [travel.ahlye.com](https://travel.ahlye.com) 试用线上版，不用安装。

## 授权

[MPL-2.0](LICENSE)，Copyright © 2026 MaxLye 与贡献者。可以免费使用、修改和架设；把改过的版本给别人时，要用同样的授权公开你改过的原本档案。你自己另外加的档案可以用任何授权，也可以不公开。

除非档案里另有说明，这里的每个档案都适用这段声明（以英文为准）：

> This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.

`src/assets` 里的 Google 地图标志属于 Google。1.0.0 到 1.0.2 是用 AGPL-3.0 发布的。
