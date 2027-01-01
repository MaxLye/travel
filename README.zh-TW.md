<p align="center"><img src="public/logo-192.png" width="96" alt=""></p>
<h1 align="center">同行帳 Easy Travel</h1>
<p align="center">給一起旅行的人用的分帳網站，可以自己架設。誰先付了錢、誰一起分、最後誰該還誰，打開就看得到。</p>
<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · 繁體中文</p>
<p align="center"><a href="https://ahlye.com/zh-tw/travel/">官網介紹</a> · <a href="https://ahlye.com/zh-tw/travel/open-source/">架設說明</a> · <a href="https://ahlye.com/zh-tw/travel/guide/">使用指南</a> · <a href="https://travel.ahlye.com">直接使用線上版</a> · <a href="https://paypal.ahlye.com/">捐款支持</a></p>

<p align="center"><img src="docs/img/zh-tw-phone.webp" width="230" align="top" alt="帳目頁"> <img src="docs/img/zh-tw-add.webp" width="230" align="top" alt="記一筆帳"> <img src="docs/img/zh-tw-settle.webp" width="230" align="top" alt="結算頁"></p>

## 有什麼功能

- **記帳與分帳**：平均分、按比例、按實際金額分；外幣照匯率換算；每筆帳可以放收據照片。
- **結算**：算出轉帳次數最少的還法，登記還款。旅行結束後可以鎖團，還款要對方確認。
- **小孩和長輩**：沒有手機的家人加成代管成員，應付的錢算在監護人那裡。
- **聊天**：群聊、私訊、小群，可以傳圖片和錄音、投票、回覆、釘選、@人。
- **行程與地圖**：每天的安排、飯店和集合點；自己決定要不要分享位置、分享多久。
- **沒有網路也能記**：先存在手機裡，連上後自動送出。
- **改動都有記錄**：誰在什麼時候改了什麼都看得到，不能刪除。
- **登入安全**：兩步驗證和 passkey。
- **三種語言**：繁體中文、簡體中文、英文。可以放到手機主畫面，像 app 一樣打開。

## 安裝（Docker，建議用這個）

需要一台裝了 [Docker](https://docs.docker.com/get-started/get-docker/) 的電腦、NAS 或雲端主機，至少 1 GB 記憶體。

**1. 下載。** 到 [Releases](https://github.com/MaxLye/travel/releases/latest) 下載，或直接用指令。ARM 的機器（樹莓派、部分 NAS、Apple 晶片的 Mac）把 `amd64` 換成 `arm64`：

```bash
mkdir easy-travel && cd easy-travel
curl -LO https://github.com/MaxLye/travel/releases/latest/download/easy-travel-amd64.tar.gz
curl -LO https://github.com/MaxLye/travel/releases/latest/download/docker-compose.yml
curl -L -o .env https://github.com/MaxLye/travel/releases/latest/download/env.example
```

**2. 放進 Docker：**

```bash
docker load -i easy-travel-amd64.tar.gz
```

**3. 設定密碼。** 用文字編輯器打開 `.env`，在 `DB_PASSWORD=` 後面填一組自己的密碼，只用英文字母和數字。

**4. 啟動：**

```bash
docker compose up -d
```

第一次要等一兩分鐘。之後打開 `http://這台機器的IP:8080`，按「註冊」建立自己的帳號。

**5. 把自己設成站長。** 站長可以幫忘記密碼的人重設，`你的帳號` 換成剛才註冊的帳號：

```bash
docker compose exec app npm run admin -- 你的帳號
```

登入後在「我的資料」就會看到「站長設定」。

### 加上網域和 https

只用 IP 打開也能記帳，但是**瀏覽器規定**要有網域和 https，才能用 passkey、推播通知、分享位置、錄音、離線使用，以及放到主畫面當 app。

<details><summary><b>做法一：沒有反向代理，讓它自動申請憑證</b></summary>

先把網域指到這台機器，並確認外面連得到 80 和 443。在 `.env` 填：

```
DOMAIN=travel.example.com
PUBLIC_URL=https://travel.example.com
TRUST_PROXY=1
APP_BIND=127.0.0.1
```

再啟動：

```bash
docker compose --profile https up -d
```

</details>

<details><summary><b>做法二：已經有反向代理（Caddy、nginx、NAS 內建的、Cloudflare Tunnel）</b></summary>

把網域轉到 `http://127.0.0.1:8080`，記得打開 WebSocket。在 `.env` 填 `PUBLIC_URL`、`TRUST_PROXY=1`，反向代理在同一台機器的話再填 `APP_BIND=127.0.0.1`，然後執行 `docker compose up -d`。

nginx 的例子在 [deploy/nginx.conf](deploy/nginx.conf)。

</details>

## 設定

全部寫在 `.env`，改完執行 `docker compose up -d`。每一項的說明在 [.env.example](.env.example)，常用的是這些：

| 名稱 | 用來做什麼 | 例子 |
|---|---|---|
| `PUBLIC_URL` | 對外的網址 | `https://travel.example.com` |
| `TRUST_PROXY` | 前面有反向代理時填 1 | `1` |
| `TIMEZONE` | 時區 | `Asia/Taipei` |
| `KEEP_PHOTOS` | 圖片保留多久，`off` 是永遠不刪 | `90d`、`6m`、`1y`、`off` |
| `KEEP_CHAT` | 聊天記錄保留多久 | `3y` |
| `CURRENCIES` | 多加的幣別，內建已有 23 種 | `BND:B$:2,PKR` |
| `DEFAULT_CURRENCY` | 建團時先選好的幣別 | `TWD` |
| `GOOGLE_MAPS_KEY` | 用 Google 地圖才需要，留空用 OpenStreetMap | |

寫錯的話不會啟動，`docker compose logs app` 會說是哪一項。已經用過的幣別不要拿掉，也不要改它的小數位數。

`GOOGLE_MAPS_KEY` 要在 Google Cloud 開通 Map Tiles API。這個金鑰會送到瀏覽器，所以一定要在 Google 後台限制只有你的網址能用。

## 更新

更新前先備份。下載新版的 `easy-travel-amd64.tar.gz`，再執行：

```bash
docker load -i easy-travel-amd64.tar.gz
docker compose up -d
```

資料會留著，資料表也會自動更新。

## 備份與還原

每天自動備份一次，保留 14 天，放在 Docker 的 `backups` 裡。備份跟資料在同一台機器上，機器壞了會一起不見，所以請定期複製到別的地方：

```bash
docker compose exec app npm run backup
docker compose cp app:/backups ./backups
```

還原某一天的備份（日期換成要的那天，會蓋掉現在的資料）：

```bash
docker compose stop app
docker compose run --rm --no-deps -T app zcat /backups/2026-12-30/app.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"'
docker compose run --rm --no-deps -T app sh -c 'cd /backups/2026-12-30 && cp -r photos voice chat vapid.json /data/'
docker compose start app
```

頭像和即時位置不會備份。

## 忘記密碼

別人忘記：站長到「我的資料 → 站長設定 → 用戶」幫對方重設。對方的驗證器和備用碼也都不見，或手機被偷時，在那裡勾選「同時關掉兩步驗證，並移除所有 passkey」。站長自己忘記：

```bash
docker compose exec app npm run reset-password -- 你的帳號
```

驗證器和備用碼也不見的話，最後再加 `--clear-2fa`。

## 其他安裝方式

<details><summary><b>自己建置 Docker 映像檔</b></summary>

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
cp .env.example .env
docker compose up -d --build
```

啟動前一樣要先在 `.env` 填 `DB_PASSWORD`。

</details>

<details><summary><b>不用 Docker：Node 22 + MySQL 8.4</b></summary>

先在 MySQL 建一個空的資料庫和帳號，寫進 `.env`。這個帳號要能建立 trigger；MySQL 有開 binlog 的話（預設有開），要把 `log_bin_trust_function_creators` 設成 1。

```bash
git clone https://github.com/MaxLye/travel.git
cd travel
npm ci
cp .env.example .env
npm run build
npm start
```

預設只開在 `127.0.0.1:3108`，要給別的機器連就在 `.env` 加 `HOST=0.0.0.0`。systemd 的服務檔在 [deploy/easy-travel.service](deploy/easy-travel.service)。上面指令裡的 `docker compose exec app` 都不用寫。

</details>

<details><summary><b>Cloudflare（Workers + D1 + R2）</b></summary>

1. 在 Cloudflare 後台開通 R2。
2. 建立 API Token：整個帳號給 **Workers → Admin**、**Workers R2 Storage → Edit**、**D1 → Edit**；要用自己的網域，再給那個網域 **Workers Routes → Edit**。
3. 在 `.env` 填 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 `APP_DOMAIN`。
4. 執行 `npm ci`，再執行 `npm run cf:check` 看 Token 對不對，最後執行 `npm run deploy`。

資料庫、儲存空間和推播金鑰會自動建立。設站長用 `npm run cf:admin -- 你的帳號 --remote`。每天的備份存在 R2 的 `backup/`。

</details>

## 開發

TypeScript、Vue 3、Hono。怎麼在自己的電腦跑、程式怎麼分、每個功能的規則，寫在 [docs/development.md](docs/development.md)（英文）。想加自己的功能又不改這個專案，讓以後更新一樣容易，做法在 [docs/extending.md](docs/extending.md)（英文）。歡迎開 issue 和 pull request，見 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。

發現安全問題請看 [SECURITY.md](SECURITY.md)，不要公開貼出來。

## 支持這個專案

同行帳是免費的。覺得好用的話，可以[請我喝杯咖啡](https://paypal.ahlye.com/)。

也可以先到 [travel.ahlye.com](https://travel.ahlye.com) 試用線上版，不用安裝。

## 授權

[MPL-2.0](LICENSE)，Copyright © 2026 MaxLye 與貢獻者。可以免費使用、修改和架設；把改過的版本給別人時，要用同樣的授權公開你改過的原本檔案。你自己另外加的檔案可以用任何授權，也可以不公開。

除非檔案裡另有說明，這裡的每個檔案都適用這段聲明（以英文為準）：

> This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.

`src/assets` 裡的 Google 地圖標誌屬於 Google。1.0.0 到 1.0.2 是用 AGPL-3.0 發布的。
