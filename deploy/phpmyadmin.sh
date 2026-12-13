#!/usr/bin/env bash
# เปิด/ปิด phpMyAdmin สำหรับจัดการฐานข้อมูล Docker (db-prod / db-uat)
#
#   bash deploy/phpmyadmin.sh start   # เปิด (ค่าเริ่มต้น)
#   bash deploy/phpmyadmin.sh stop    # ปิด
#   bash deploy/phpmyadmin.sh status  # ดูสถานะ
set -euo pipefail

ACTION="${1:-start}"
export GAPV4_HOME="${GAPV4_HOME:-/opt/gapv4}"
STACK_ENV="$GAPV4_HOME/env/stack.env"

cd "$(dirname "$0")/.."

if [ ! -f "$STACK_ENV" ]; then
  echo "[ERROR] ไม่พบไฟล์ $STACK_ENV (หรือตั้งค่า GAPV4_HOME)" >&2
  exit 1
fi

compose() {
  docker compose -p gapv4 --env-file "$STACK_ENV" -f deploy/docker-compose.yaml "$@"
}

case "$ACTION" in
  start|up)
    compose --profile tools up -d phpmyadmin
    echo ""
    echo "phpMyAdmin เปิดแล้ว (พอร์ต 127.0.0.1:8335)"
    echo "ถ้าเข้าจากเครื่องตัวเอง ให้ทำ SSH tunnel:"
    echo "  ssh -L 8335:127.0.0.1:8335 <user>@<server>"
    echo "แล้วเปิดเบราว์เซอร์ไปที่ http://localhost:8335"
    ;;
  stop|down)
    compose stop phpmyadmin
    echo "ปิด phpMyAdmin แล้ว"
    ;;
  status|ps)
    compose ps phpmyadmin
    ;;
  *)
    echo "ใช้: $0 [start|stop|status]" >&2
    exit 2
    ;;
esac
