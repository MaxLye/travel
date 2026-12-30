#!/bin/bash
# 开一个临时、独立的 MySQL 来执行指令，结束就删除。不会碰到正式资料库。
# 用法：test/with-mysql.sh <指令…>；指令里可用 mkdb <名称> 产生空资料库的设定文件
set -e
T=$(mktemp -d /tmp/etmysql.XXXXXX); chmod 755 "$T"; AS=(); [ "$(id -u)" = 0 ] && { chown nobody "$T"; AS=(setpriv --reuid=nobody --regid=nogroup --clear-groups); }
cp "$(command -v mysqld || echo /usr/sbin/mysqld)" "$T/mysqld-test"   # 复制一份，避开系统服务专用的路径限制
O=(--no-defaults --datadir="$T/d" --socket="$T/s" --pid-file="$T/p" --skip-networking --mysqlx=OFF --innodb-buffer-pool-size=64M --log-error="$T/err.log" --lc-messages-dir=/usr/share/mysql --plugin-dir=/usr/lib/mysql/plugin --log-bin-trust-function-creators=1)
"${AS[@]}" "$T/mysqld-test" "${O[@]}" --initialize-insecure || { cat "$T/err.log"; exit 1; }
"${AS[@]}" "$T/mysqld-test" "${O[@]}" ${MYSQLD_EXTRA:-} & P=$!
trap 'kill $P; wait $P 2>/dev/null; rm -rf "$T"' EXIT
export MYSQL_T="$T"
for i in $(seq 60); do mysql --no-defaults -uroot -S "$T/s" -e 'select 1' >/dev/null 2>&1 && break; sleep .25; done
mkdb() {
  mysql --no-defaults -uroot -S "$MYSQL_T/s" >&2 <<SQL
CREATE DATABASE $1 CHARACTER SET utf8mb4;
CREATE USER '$1'@'%' IDENTIFIED BY 'p"w#1 !x';
GRANT ALL PRIVILEGES ON $1.* TO '$1'@'%';
SQL
  printf 'DB_HOST=localhost\nDB_SOCKET=%s\nDB_NAME=%s\nDB_USER=%s\nDB_PASSWORD=p"w#1 !x\n' "$MYSQL_T/s" "$1" "$1" > "$MYSQL_T/$1.conf"; echo "$MYSQL_T/$1.conf"; }
export -f mkdb
bash -c "$*"
