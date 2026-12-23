#!/usr/bin/env bash
# 练 · FITPLAN 一键初始化（Ubuntu 22.04 / 阿里云 ECS）
#
# 用法（在服务器上，以 root 或有 sudo 的账号执行）：
#   sudo bash bootstrap.sh
#
# 做的事：装环境 → 加 swap → 建目录/账号 → 生成 server/.env → 建库建用户
#        → 装 systemd 服务 → 配 Nginx（80 + 8080）→ 自检
# 可重复执行：已存在的 .env / 数据库 / 服务不会被覆盖，只会校正。
set -euo pipefail

APP_DIR=/opt/fitplan
ENV_DIR="$APP_DIR/server"
ENV_FILE="$ENV_DIR/.env"
NGINX_SITE=/etc/nginx/sites-available/fitplan
UNIT=/etc/systemd/system/fitplan-api.service

log()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[!] %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m[x] %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行：sudo bash bootstrap.sh"

# ---------------------------------------------------------------- 1. 基础环境
log "安装系统依赖"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nginx mysql-server openjdk-17-jre-headless curl ca-certificates openssl >/dev/null
java -version 2>&1 | head -1
nginx -v 2>&1

# ---------------------------------------------------------------- 2. swap（2G 内存必须）
if ! swapon --show | grep -q '/swapfile'; then
  log "创建 2G swap"
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
else
  log "swap 已存在，跳过"
fi

# ---------------------------------------------------------------- 3. 目录与运行账号
log "准备目录与运行账号"
mkdir -p "$APP_DIR"/{dist,server,backups}
id -u fitplan >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin fitplan
chown -R fitplan:fitplan "$APP_DIR"
chmod 755 "$APP_DIR"
# Nginx 以 www-data 身份读静态文件，dist 必须对其他用户可读
chmod -R a+rX "$APP_DIR/dist"

[ -f "$APP_DIR/fitplan-api.jar" ] || warn "还没上传 fitplan-api.jar，服务会启动失败，记得 scp 后 restart"
[ -n "$(ls -A "$APP_DIR/dist" 2>/dev/null || true)" ] || warn "dist/ 是空的，页面会 404，记得上传前端产物"

# ---------------------------------------------------------------- 4. 生成 server/.env
if [ -f "$ENV_FILE" ]; then
  log "server/.env 已存在，保留原值"
  MYSQL_PASSWORD=$(grep -E '^MYSQL_PASSWORD=' "$ENV_FILE" | cut -d= -f2- || true)
  [ -n "$MYSQL_PASSWORD" ] || die "server/.env 里没有 MYSQL_PASSWORD"
else
  log "生成 server/.env（随机口令）"
  MYSQL_PASSWORD=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 24)
  ADMIN_PASSWORD=$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 16)

  PUBLIC_IP=$(curl -s --max-time 3 http://100.100.100.200/latest/meta-data/eipv4 || true)
  [ -n "$PUBLIC_IP" ] || PUBLIC_IP=$(curl -s --max-time 5 https://api.ipify.org || true)
  [ -n "$PUBLIC_IP" ] || PUBLIC_IP="127.0.0.1"

  cat > "$ENV_FILE" <<EOF
# 由 deploy/bootstrap.sh 生成于 $(date '+%F %T')
# 正式域名下来后，把下面两个 http://IP 改成 https://域名

MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=fitplan
MYSQL_PASSWORD=$MYSQL_PASSWORD
MYSQL_DATABASE=fitplan

FITPLAN_API_PORT=8787
FITPLAN_FRONT=http://$PUBLIC_IP
FITPLAN_PUBLIC_BASE=
FITPLAN_ORIGINS=http://$PUBLIC_IP
FITPLAN_SESSION_DAYS=30
FITPLAN_HEALTH_DETAIL=0

ALIPAY_APP_ID=
ALIPAY_GATEWAY=https://openapi.alipay.com/gateway.do
ALIPAY_APP_PRIVATE_KEY=
ALIPAY_APP_PRIVATE_KEY_FILE=
ALIPAY_PUBLIC_KEY=
ALIPAY_PUBLIC_KEY_FILE=
FITPLAN_PRO_PRICE_YUAN=8
FITPLAN_PRO_DAYS=30
FITPLAN_PRO_SUBJECT=练 · Pro 会员

# AI 教练：填了 key 才有问答；本机命令不依赖它
DEEPSEEK_API_KEY=
FITPLAN_AI_BASE_URL=https://api.deepseek.com/v1
FITPLAN_AI_MODEL=deepseek-chat
FITPLAN_AI_DAILY_TURNS=15
FITPLAN_AI_TIMEOUT_SECONDS=30

# 拍照估热量：默认千问视觉 qwen3-vl-plus；换豆包只改 base/model/key
FITPLAN_VISION_API_KEY=
FITPLAN_VISION_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
FITPLAN_VISION_MODEL=qwen3-vl-plus
FITPLAN_VISION_DAILY_PHOTOS=3
FITPLAN_VISION_TIMEOUT_SECONDS=60

FITPLAN_ADMIN_LOGIN=ops_admin
FITPLAN_ADMIN_PASSWORD=$ADMIN_PASSWORD
FITPLAN_ADMIN_SESSION_HOURS=12
FITPLAN_ADMIN_IPS=
EOF

  cat > /root/fitplan-credentials.txt <<EOF
FITPLAN 上线凭据（$(date '+%F %T')）
公网地址      http://$PUBLIC_IP
管理端        http://$PUBLIC_IP/#/admin
管理员账号    ops_admin
管理员口令    $ADMIN_PASSWORD
数据库口令    $MYSQL_PASSWORD
凭据文件      /root/fitplan-credentials.txt（chmod 600）
首次登录管理端后按提示改密。
EOF
  chmod 600 /root/fitplan-credentials.txt
fi

chown fitplan:fitplan "$ENV_FILE"
chmod 600 "$ENV_FILE"

# ---------------------------------------------------------------- 5. 数据库
log "建库建账号"
if ! mysql -N -e "SELECT 1" >/dev/null 2>&1; then
  die "连不上 MySQL，先看 systemctl status mysql"
fi
mysql <<SQL
CREATE DATABASE IF NOT EXISTS fitplan CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'fitplan'@'localhost' IDENTIFIED BY '$MYSQL_PASSWORD';
ALTER USER 'fitplan'@'localhost' IDENTIFIED BY '$MYSQL_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON fitplan.* TO 'fitplan'@'localhost';
FLUSH PRIVILEGES;
SQL
mysql -u fitplan -p"$MYSQL_PASSWORD" -e "SELECT 1" >/dev/null 2>&1 \
  && log "fitplan 账号可登录" || die "fitplan 账号登录失败"

# ---------------------------------------------------------------- 6. systemd
log "安装 systemd 服务"
cat > "$UNIT" <<'EOF'
[Unit]
Description=Fitplan API
After=network.target mysql.service
Wants=mysql.service

[Service]
Type=simple
User=fitplan
Group=fitplan
WorkingDirectory=/opt/fitplan
ExecStart=/usr/bin/java -Xms256m -Xmx512m -Dfile.encoding=UTF-8 -jar /opt/fitplan/fitplan-api.jar
Restart=always
RestartSec=3
SuccessExitStatus=143
TimeoutStopSec=20
StandardOutput=journal
StandardError=journal
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable fitplan-api >/dev/null 2>&1
if [ -f "$APP_DIR/fitplan-api.jar" ]; then
  systemctl restart fitplan-api
else
  warn "跳过启动：等 jar 上传后再执行 systemctl restart fitplan-api"
fi

# ---------------------------------------------------------------- 7. Nginx
log "配置 Nginx（80 + 8080 双端口）"
cat > "$NGINX_SITE" <<'EOF'
upstream fitplan_api {
    server 127.0.0.1:8787;
    keepalive 16;
}

server {
    listen 80 default_server;
    listen [::]:80 default_server;
    listen 8080;
    server_name _;

    root /opt/fitplan/dist;
    index index.html;
    charset utf-8;
    client_max_body_size 10m;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_types text/css application/javascript application/json image/svg+xml application/manifest+json application/wasm;

    location /api/ {
        proxy_pass http://fitplan_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;
        proxy_read_timeout 60s;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    location = /index.html {
        add_header Cache-Control "no-cache, must-revalidate";
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|svg|webp|woff|woff2|wasm)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        access_log off;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/fitplan
nginx -t
systemctl enable nginx >/dev/null 2>&1
systemctl reload nginx

# ---------------------------------------------------------------- 8. 自检
log "自检"
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then break; fi
  sleep 1
done

echo "--- 后端 /api/health ---"
curl -s http://127.0.0.1:8787/api/health || echo "（无响应）"
echo
echo "--- 经 Nginx ---"
curl -s -o /dev/null -w '首页 %{http_code}\n' http://127.0.0.1/ || true
curl -s -o /dev/null -w '接口 %{http_code}\n' http://127.0.0.1/api/health || true
echo "--- 管理员接口（应为 401 或 404）---"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/api/admin/me || true

PUBLIC_IP=$(grep -E '^FITPLAN_FRONT=' "$ENV_FILE" | sed 's|.*//||')
cat <<EOF

============================================================
部署完成
  首页    http://$PUBLIC_IP
  备用    http://$PUBLIC_IP:8080   （80 被备案拦截时用这个）
  管理端  http://$PUBLIC_IP/#/admin
  凭据    /root/fitplan-credentials.txt

还没做的：
  1. 阿里云安全组放行 80 / 8080 / 443 / 22
  2. 上传 dist/ 与 fitplan-api.jar 后：systemctl restart fitplan-api
  3. 域名备案下来后：bash enable-https.sh 你的域名 你的邮箱
============================================================
EOF
