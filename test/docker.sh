#!/bin/bash
# Really sets it up with Docker, following the README: start, sign up, make a site admin, back up, restore. Usage: test/docker.sh [image name, easy-travel by default]
# Uses temporary containers and data that are deleted afterwards, and touches nothing else
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="et-test-$$"; T=$(mktemp -d); PORT=${PORT:-18080}; B=http://127.0.0.1:$PORT
cp docker-compose.yml "$T/"; sed "s/^DB_PASSWORD=.*/DB_PASSWORD=test$RANDOM$RANDOM/; s/^APP_PORT=.*/APP_PORT=$PORT/; s/^TIMEZONE=.*/TIMEZONE=Asia\/Tokyo/; s/^KEEP_CHAT=.*/KEEP_CHAT=off/" .env.example > "$T/.env"
sed -i "s|image: easy-travel$|image: ${1:-easy-travel}|" "$T/docker-compose.yml"; cd "$T"
dc() { docker compose "$@"; }
trap 'c=$?; [ $c = 0 ] || dc logs --tail 60; dc down -v --remove-orphans >/dev/null 2>&1; rm -rf "$T"; exit $c' EXIT
say() { echo "▶ $*"; }
post() { curl -fsS -b "$T/$1" -c "$T/$1" -H 'content-type: application/json' -H "origin: $B" -d "$3" "$B/api$2"; }

say Start; dc --profile https config -q; dc up -d --wait
say The settings are applied; curl -fsS "$B/api/site" | grep -q '"zone":"Asia/Tokyo".*"chat":null'; curl -fsSI "$B/" | grep -qi content-security-policy
say Sign up and make a site admin; post a /register '{"login":"docker-a","name":"A","password":"tabi-kaki-1"}' >/dev/null; dc exec -T app npm run -s admin -- docker-a; curl -fsS -b "$T/a" "$B/api/me" | grep -q '"admin":true'
say No passkeys when opened by IP; [ "$(curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H "origin: $B" -d '{}' "$B/api/login/passkey/options")" = 400 ]
say Back up; dc exec -T app npm run -s backup; D=$(dc exec -T app ls /backups | tr -d '\r' | tail -1); post b /register '{"login":"docker-b","name":"B","password":"tabi-kaki-1"}' >/dev/null
say "Restore $D"; dc stop app
dc run --rm --no-deps -T app zcat "/backups/$D/app.sql.gz" | dc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"'
dc run --rm --no-deps -T app sh -c "cd /backups/$D && cp -r photos voice chat vapid.json /data/"
dc start app; for _ in $(seq 60); do curl -fsS "$B/api/site" >/dev/null 2>&1 && break; sleep 1; done
post c /login '{"login":"docker-a","password":"tabi-kaki-1"}' | grep -q '"ok":true'; [ "$(curl -sS -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H "origin: $B" -d '{"login":"docker-b","password":"tabi-kaki-1"}' "$B/api/login")" = 401 ]
echo '✔ All good'
