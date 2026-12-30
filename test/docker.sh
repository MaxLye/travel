#!/bin/bash
# 照 README 的步骤，用 Docker 真的架一次：启动、注册、设站长、备份、还原。用法：test/docker.sh [映像名称，预设 easy-travel]
# 会开一组临时的容器与资料，结束就删掉，不会碰到别的
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="et-test-$$"; T=$(mktemp -d); PORT=${PORT:-18080}; B=http://127.0.0.1:$PORT
cp docker-compose.yml "$T/"; sed "s/^DB_PASSWORD=.*/DB_PASSWORD=test$RANDOM$RANDOM/; s/^APP_PORT=.*/APP_PORT=$PORT/; s/^TIMEZONE=.*/TIMEZONE=Asia\/Tokyo/; s/^KEEP_CHAT=.*/KEEP_CHAT=off/" .env.example > "$T/.env"
sed -i "s|image: easy-travel$|image: ${1:-easy-travel}|" "$T/docker-compose.yml"; cd "$T"
dc() { docker compose "$@"; }
trap 'c=$?; [ $c = 0 ] || dc logs --tail 60; dc down -v --remove-orphans >/dev/null 2>&1; rm -rf "$T"; exit $c' EXIT
say() { echo "▶ $*"; }
post() { curl -fsS -b "$T/$1" -c "$T/$1" -H 'content-type: application/json' -H "origin: $B" -d "$3" "$B/api$2"; }

say 启动; dc --profile https config -q; dc up -d --wait
say 设定有带进去; curl -fsS "$B/api/site" | grep -q '"zone":"Asia/Tokyo".*"chat":null'; curl -fsSI "$B/" | grep -qi content-security-policy
say 注册与设站长; post a /register '{"login":"docker-a","name":"A","password":"tabi-kaki-1"}' >/dev/null; dc exec -T app npm run -s admin -- docker-a; curl -fsS -b "$T/a" "$B/api/me" | grep -q '"admin":true'
say 用 IP 打开时不开放 passkey; [ "$(curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H "origin: $B" -d '{}' "$B/api/login/passkey/options")" = 400 ]
say 备份; dc exec -T app npm run -s backup; D=$(dc exec -T app ls /backups | tr -d '\r' | tail -1); post b /register '{"login":"docker-b","name":"B","password":"tabi-kaki-1"}' >/dev/null
say "还原 $D"; dc stop app
dc run --rm --no-deps -T app zcat "/backups/$D/app.sql.gz" | dc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"'
dc run --rm --no-deps -T app sh -c "cd /backups/$D && cp -r photos voice chat vapid.json /data/"
dc start app; for _ in $(seq 60); do curl -fsS "$B/api/site" >/dev/null 2>&1 && break; sleep 1; done
post c /login '{"login":"docker-a","password":"tabi-kaki-1"}' | grep -q '"ok":true'; [ "$(curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H "origin: $B" -d '{"login":"docker-b","password":"tabi-kaki-1"}' "$B/api/login")" = 401 ]
echo '✔ 全部正常'
