#!/usr/bin/env bash
# One-shot deploy of QaidaQashan on a fresh Ubuntu 24.04 server.
#   curl -fsSL https://raw.githubusercontent.com/Yesqat/QaidaQashan/main/scripts/deploy-all.sh | sudo bash
# Safe to run again: each step checks what is already in place.
set -euo pipefail

DOMAIN=qaidaqashan.asia
APP_DIR=/opt/QaidaQashan
REPO=https://github.com/Yesqat/QaidaQashan.git

if [ "$(id -u)" -ne 0 ]; then
    echo "sudo арқылы іске қосыңыз." >&2
    exit 1
fi
export DEBIAN_FRONTEND=noninteractive

printf '\n==> [1/5] git орнату\n'
apt-get update -q
apt-get install -y -q git ca-certificates curl

printf '\n==> [2/5] Репозиторийді клондау (%s)\n' "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then
    git clone --filter=blob:none --no-checkout "$REPO" "$APP_DIR"
    cd "$APP_DIR"
    git sparse-checkout set --no-cone '/*' '!/assets/source/'
    git checkout main
else
    cd "$APP_DIR"
    git pull --ff-only || true
fi

printf '\n==> [3/5] Сервер дайындығы (Docker, порттар, swap)\n'
bash "$APP_DIR/scripts/server-setup.sh"

printf '\n==> [4/5] .env баптау (домен: %s)\n' "$DOMAIN"
cd "$APP_DIR"
[ -f .env ] || cp deploy.env.example .env
sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$DOMAIN|" .env
sed -i "s|^PUBLIC_URL=.*|PUBLIC_URL=https://$DOMAIN|" .env
grep -E '^(SITE_ADDRESS|PUBLIC_URL)=' .env

printf '\n==> [5/6] Docker build + up (бірнеше минут алады)\n'
docker compose up -d --build

printf '\n==> [6/6] Күнделікті сақтық көшірме (03:30)\n'
apt-get install -y -q cron
systemctl enable --now cron || true
cat > /etc/cron.d/qaidaqashan-backup <<CRON
# QaidaQashan: daily SQLite backup, keeping the last 14 copies.
30 3 * * * root cd $APP_DIR && scripts/backup.sh --compose /var/backups/qaidaqashan 14
CRON
chmod 0644 /etc/cron.d/qaidaqashan-backup
echo "Cron орнатылды:"; cat /etc/cron.d/qaidaqashan-backup

printf '\n================================\n'
printf 'ОРНАТУ АЯҚТАЛДЫ.\n'
docker compose ps || true
printf 'Сайт: https://%s\n' "$DOMAIN"
printf '================================\n'
