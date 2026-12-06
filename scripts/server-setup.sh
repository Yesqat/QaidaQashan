#!/usr/bin/env bash
# Prepares an Oracle Cloud Ubuntu 24.04 server (ARM or x86) to run QaidaQashan with Docker Compose.
#
#   sudo scripts/server-setup.sh
#
# Safe to run again: every step checks what is already in place. The script asks for no secrets and
# stores none, and it does not clone the repository: DEPLOY.md does that by hand.
set -euo pipefail

BACKUPS=/var/backups/qaidaqashan
APP_DIR=/opt/QaidaQashan
# Oracle's Ubuntu image names its default account "ubuntu".
LOGIN_USER=ubuntu

step() { printf '\n==> %s\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
    echo "Скриптті sudo арқылы іске қосыңыз: sudo $0" >&2
    exit 1
fi
# shellcheck source=/dev/null
. /etc/os-release
if [ "${ID:-}" != ubuntu ]; then
    echo "Ескерту: скрипт Ubuntu 24.04 үшін жазылған. Бұл жүйе: ${PRETTY_NAME:-белгісіз}." >&2
fi
export DEBIAN_FRONTEND=noninteractive

step "Пакеттер: git, sqlite3, iptables-persistent"
apt-get update -q
# iptables-persistent would ask whether to save the current rules. Answer in advance.
echo "iptables-persistent iptables-persistent/autosave_v4 boolean true" | debconf-set-selections
echo "iptables-persistent iptables-persistent/autosave_v6 boolean true" | debconf-set-selections
apt-get install -y -q ca-certificates curl git sqlite3 iptables-persistent netfilter-persistent

step "Docker Engine және Compose"
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    echo "Docker бұрыннан орнатылған: $(docker --version)"
else
    # Docker's official apt repository, as in docs.docker.com/engine/install/ubuntu.
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc]" \
        "https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
        > /etc/apt/sources.list.d/docker.list
    apt-get update -q
    apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
if id "$LOGIN_USER" >/dev/null 2>&1; then
    if id -nG "$LOGIN_USER" | tr ' ' '\n' | grep -qx docker; then
        echo "$LOGIN_USER бұрыннан docker тобында."
    else
        usermod -aG docker "$LOGIN_USER"
        echo "$LOGIN_USER docker тобына қосылды. SSH-тан шығып, қайта кіріңіз."
    fi
fi

step "iptables: 80/tcp, 443/tcp және 443/udp порттары"
# Oracle's Ubuntu image ends the INPUT chain with a REJECT rule. An ACCEPT rule after it never
# matches, so each rule goes right before the first REJECT.
first_reject() {
    iptables -S INPUT | awk 'NR > 1 && / -j REJECT/ { print NR - 1; exit }'
}
rule_position() {  # protocol port: the number of the matching ACCEPT rule, as iptables -I counts
    iptables -S INPUT | awk -v proto="-p $1 " -v port="--dport $2 " \
        'NR > 1 && index($0, proto) && index($0, port) && / -j ACCEPT/ { print NR - 1; exit }'
}
open_port() {
    local proto=$1 port=$2 reject position
    local rule=(-p "$proto" -m state --state NEW -m "$proto" --dport "$port" -j ACCEPT)
    reject=$(first_reject)
    if iptables -C INPUT "${rule[@]}" 2>/dev/null; then
        position=$(rule_position "$proto" "$port")
        if [ -z "$reject" ] || [ "${position:-0}" -lt "$reject" ]; then
            echo "$port/$proto бұрыннан ашық."
            return
        fi
        # The rule sits after REJECT, where it has no effect. Move it.
        iptables -D INPUT "${rule[@]}"
        reject=$(first_reject)
    fi
    if [ -n "$reject" ]; then
        iptables -I INPUT "$reject" "${rule[@]}"
    else
        iptables -A INPUT "${rule[@]}"
    fi
    echo "$port/$proto ашылды."
}
open_port tcp 80
open_port tcp 443
open_port udp 443
netfilter-persistent save

step "Swap"
memory_kb=$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo)
if [ -n "$(swapon --show --noheadings)" ]; then
    echo "Swap бұрыннан қосулы:"
    swapon --show
elif [ "$memory_kb" -lt $((2 * 1024 * 1024)) ]; then
    # Building the frontend and the image needs more memory than a 1 GB server has.
    if [ ! -f /swapfile ]; then
        fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096
        chmod 600 /swapfile
        mkswap /swapfile
    fi
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    echo "4 ГБ swap қосылды."
else
    echo "Жад жеткілікті ($((memory_kb / 1024)) МБ), swap қажет емес."
fi

step "Сақтық көшірмелер қалтасы"
# The copies hold e-mail addresses and password hashes. Only root and the login user, who
# downloads them with scp, may read them.
if id "$LOGIN_USER" >/dev/null 2>&1; then
    install -d -m 0750 -o root -g "$LOGIN_USER" "$BACKUPS"
else
    install -d -m 0700 "$BACKUPS"
fi
ls -ld "$BACKUPS"

cat <<EOF

Сервер дайын. Келесі қадамдар (толығы DEPLOY.md файлында):

1. SSH-тан шығып, қайта кіріңіз. Сонда docker тобы күшіне енеді.
2. Репозиторийді $APP_DIR қалтасына көшіріңіз (DEPLOY.md-дегі sparse-checkout пәрмендері).
3. Баптауларды толтырыңыз:
     cd $APP_DIR
     cp deploy.env.example .env
     nano .env
4. Сайтты іске қосыңыз:
     docker compose up -d --build
     docker compose logs -f app
5. Күн сайынғы сақтық көшірме үшін sudo crontab -e ішіне мына жолды қосыңыз:
     30 3 * * * cd $APP_DIR && scripts/backup.sh --compose $BACKUPS 14
EOF
