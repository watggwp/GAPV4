#!/usr/bin/env bash
# deploy GAPV4 บน server: SSH เข้าเครื่อง แล้วสั่งในโฟลเดอร์โค้ด (/opt/gapv4/app) หลัง git pull
#
#   bash deploy/deploy.sh uat      # UAT อย่างเดียว
#   bash deploy/deploy.sh prod     # production อย่างเดียว
#   bash deploy/deploy.sh both     # UAT ก่อน ถ้าผ่านค่อย production
#
# ขั้นตอนต่อ stage: เปิด DB → สำรอง DB → build image → migrate → เปิดแอปใหม่ → รอ heartbeat ผ่าน
# ขั้นไหนพัง สคริปต์หยุดทันที (แอปตัวเดิมยังรันอยู่ถ้ายังไม่ถึงขั้นเปิดแอปใหม่)
set -euo pipefail

TARGET="${1:-}"
case "$TARGET" in
  uat)  STAGES=(uat) ;;
  prod) STAGES=(prod) ;;
  both) STAGES=(uat prod) ;;
  *) echo "ใช้: $0 uat|prod|both" >&2; exit 2 ;;
esac

export GAPV4_HOME="${GAPV4_HOME:-/opt/gapv4}"
ENV_DIR="$GAPV4_HOME/env"
BACKUP_DIR="$GAPV4_HOME/backups"
KEEP_BACKUPS="${KEEP_BACKUPS:-14}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"

cd "$(dirname "$0")/.."

# production ต้องมาจาก main เท่านั้น (กันเผลอเอา branch ทดลองขึ้นของจริง)
branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$TARGET" != uat ] && [ "$branch" != main ]; then
  echo "production deploy ได้จาก main เท่านั้น (ตอนนี้อยู่ที่ $branch) สลับด้วย: git switch main && git pull" >&2
  exit 1
fi

compose() {
  docker compose -p gapv4 --env-file "$ENV_DIR/stack.env" -f deploy/docker-compose.yaml "$@"
}

log() { echo "[$(date '+%F %T')] $*"; }

# ---------- ตรวจไฟล์ค่าจริงก่อนเริ่ม ----------
for f in stack.env "${STAGES[@]/%/.env}"; do
  [ -s "$ENV_DIR/$f" ] || { echo "ไม่พบ $ENV_DIR/$f (ดู README หัวข้อ Deploy ด้วย Docker)" >&2; exit 1; }
done
mkdir -p "$BACKUP_DIR"

wait_healthy() {
  local service="$1" timeout="$2" waited=0 id status
  id="$(compose ps -q "$service")"
  [ -n "$id" ] || { echo "ไม่พบ container ของ $service" >&2; return 1; }
  while :; do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo unknown)"
    [ "$status" = "healthy" ] && return 0
    if [ "$waited" -ge "$timeout" ]; then
      echo "$service ไม่ healthy ภายใน ${timeout}s (สถานะ: $status)" >&2
      compose logs --tail 80 "$service" >&2 || true
      return 1
    fi
    sleep 5; waited=$((waited + 5))
  done
}

backup_db() {
  local stage="$1" file
  file="$BACKUP_DIR/$stage-$(date +%F-%H%M%S).sql.gz"
  log "สำรองฐานข้อมูล $stage → $file"
  # รหัสผ่านอ่านจากตัวแปรใน container ไม่ผ่าน command line ของ host
  compose exec -T "db-$stage" sh -c \
    'exec mariadb-dump --single-transaction --routines --triggers -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' \
    | gzip > "$file"
  # dump ที่สมบูรณ์จะจบด้วยบรรทัด "-- Dump completed"
  if ! gzip -dc "$file" | tail -n 1 | grep -q "Dump completed"; then
    echo "สำรองฐานข้อมูล $stage ไม่สมบูรณ์ หยุด deploy" >&2
    exit 1
  fi
  # เก็บไว้ $KEEP_BACKUPS ไฟล์ล่าสุดต่อ stage
  ls -1t "$BACKUP_DIR/$stage-"*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
}

deploy_stage() {
  local stage="$1"
  log "===== deploy $stage ($(git rev-parse --short HEAD)) ====="

  compose up -d "db-$stage"
  wait_healthy "db-$stage" 120

  backup_db "$stage"

  log "build image $stage"
  compose build "app-$stage"

  log "migrate ฐานข้อมูล $stage"
  compose run --rm --no-deps "app-$stage" node scripts/migrate.js deploy

  log "เปิดแอป $stage ตัวใหม่"
  compose up -d --no-deps "app-$stage"
  wait_healthy "app-$stage" "$HEALTH_TIMEOUT"
  log "$stage พร้อมใช้งาน"
}

for stage in "${STAGES[@]}"; do
  deploy_stage "$stage"
done

log "เปิด nginx และ cloudflared"
compose up -d nginx cloudflared

docker image prune -f >/dev/null
log "deploy เสร็จ: ${STAGES[*]}"
