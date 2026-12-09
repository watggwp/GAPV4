#!/usr/bin/env bash
# นำข้อมูลเข้าฐานข้อมูลใน Docker (ใช้ครั้งแรกตอนย้ายระบบ หรือกู้คืนจาก backup)
#
#   bash deploy/import-db.sh prod /path/to/dump.sql      # หรือ .sql.gz
#   bash deploy/import-db.sh uat  /opt/gapv4/backups/prod-2026-12-10-030000.sql.gz
#
# ⚠️ ทับข้อมูลเดิมในฐานข้อมูลนั้นทั้งหมด สคริปต์จะสำรองของเดิมไว้ก่อน และหยุดแอปของ stage นั้นระหว่าง import
set -euo pipefail

STAGE="${1:-}"; FILE="${2:-}"
case "$STAGE" in prod|uat) ;; *) echo "ใช้: $0 prod|uat <ไฟล์ .sql หรือ .sql.gz>" >&2; exit 2 ;; esac
[ -s "$FILE" ] || { echo "ไม่พบไฟล์ $FILE" >&2; exit 1; }

export GAPV4_HOME="${GAPV4_HOME:-/opt/gapv4}"
cd "$(dirname "$0")/.."
compose() { docker compose -p gapv4 --env-file "$GAPV4_HOME/env/stack.env" -f deploy/docker-compose.yaml "$@"; }

read -r -p "ทับข้อมูลทั้งหมดในฐานข้อมูล $STAGE ด้วย $FILE ? พิมพ์ $STAGE เพื่อยืนยัน: " answer
[ "$answer" = "$STAGE" ] || { echo "ยกเลิก"; exit 1; }

compose up -d "db-$STAGE"
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q "db-$STAGE")")" = healthy ]; do sleep 3; done

mkdir -p "$GAPV4_HOME/backups"
before="$GAPV4_HOME/backups/$STAGE-before-import-$(date +%F-%H%M%S).sql.gz"
echo "สำรองของเดิม → $before"
compose exec -T "db-$STAGE" sh -c 'exec mariadb-dump --single-transaction --routines --triggers -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' | gzip > "$before"

compose stop "app-$STAGE" 2>/dev/null || true

echo "import $FILE → db-$STAGE"
if [[ "$FILE" == *.gz ]]; then reader=(gzip -dc "$FILE"); else reader=(cat "$FILE"); fi
"${reader[@]}" | compose exec -T "db-$STAGE" sh -c 'exec mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"'

echo "เสร็จ ต่อไป deploy $STAGE (GitHub Actions หรือ bash deploy/deploy.sh $STAGE) เพื่อรัน migration และเปิดแอป"
