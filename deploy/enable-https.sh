#!/usr/bin/env bash
# 练 · FITPLAN 切换 HTTPS（备案下来之后用）
#
# 用法：sudo bash enable-https.sh 你的域名 example@mail.com
#
# 前提：
#   1. 域名 A 记录已指向本机公网 IP，且已完成 ICP 备案（大陆节点必须）
#   2. 安全组放行 80 / 443
#   3. bootstrap.sh 已经跑过
#
# 做的事：改 .env 里的前端地址 → 改 Nginx server_name → certbot 签证书并强制 301
set -euo pipefail

DOMAIN=${1:-}
EMAIL=${2:-}
APP_DIR=/opt/fitplan
ENV_FILE="$APP_DIR/server/.env"
NGINX_SITE=/etc/nginx/sites-available/fitplan

[ "$(id -u)" -eq 0 ] || { echo "请用 root 执行"; exit 1; }
[ -n "$DOMAIN" ] || { echo "用法：sudo bash enable-https.sh 你的域名 你的邮箱"; exit 1; }
[ -n "$EMAIL" ]  || { echo "缺少邮箱参数（certbot 要用）"; exit 1; }
[ -f "$ENV_FILE" ] || { echo "找不到 $ENV_FILE，先跑 bootstrap.sh"; exit 1; }

echo "==> 检查域名解析"
RESOLVED=$(getent hosts "$DOMAIN" | awk '{print $1}' | head -1 || true)
PUBLIC_IP=$(curl -s --max-time 3 http://100.100.100.200/latest/meta-data/eipv4 || curl -s https://api.ipify.org)
echo "    域名解析: ${RESOLVED:-无}"
echo "    本机公网: $PUBLIC_IP"
if [ "$RESOLVED" != "$PUBLIC_IP" ]; then
  echo "[!] 解析不一致。certbot 会失败，先确认 A 记录。"
  read -r -p "    仍要继续？[y/N] " ans
  [ "$ans" = "y" ] || exit 1
fi

echo "==> 更新 server/.env 的前端地址"
cp "$ENV_FILE" "$ENV_FILE.bak.$(date +%s)"
sed -i -E "s|^FITPLAN_FRONT=.*|FITPLAN_FRONT=https://$DOMAIN|" "$ENV_FILE"
sed -i -E "s|^FITPLAN_ORIGINS=.*|FITPLAN_ORIGINS=https://$DOMAIN|" "$ENV_FILE"
chmod 600 "$ENV_FILE"
chown fitplan:fitplan "$ENV_FILE"

echo "==> 改 Nginx server_name"
sed -i -E "s|server_name .*;|server_name $DOMAIN;|" "$NGINX_SITE"
nginx -t && systemctl reload nginx

echo "==> 申请证书"
if ! command -v certbot >/dev/null; then
  apt-get update -qq && export DEBIAN_FRONTEND=noninteractive && apt-get install -y -qq certbot python3-certbot-nginx
fi
certbot --nginx -d "$DOMAIN" --agree-tos -m "$EMAIL" --redirect --non-interactive

echo "==> 重启后端（让新的前端地址生效）"
systemctl restart fitplan-api
sleep 5

echo "==> 自检"
curl -fsS "https://$DOMAIN/api/health" && echo
curl -s -o /dev/null -w '首页 %{http_code}\n' "https://$DOMAIN/"
curl -s -o /dev/null -w 'admin %{http_code}（应为 401/404）\n' "https://$DOMAIN/api/admin/me"

cat <<EOF

============================================================
HTTPS 已启用：https://$DOMAIN
  证书自动续期由 certbot.timer 负责，检查：
    systemctl list-timers | grep certbot
    certbot renew --dry-run
============================================================
EOF
