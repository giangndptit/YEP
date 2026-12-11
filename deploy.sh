#!/usr/bin/env bash
# Deploy YEP lên server (nginx + pm2, Cloudflare SSL = Flexible).
# Chạy từ thư mục repo:   ./deploy.sh
# Cập nhật code:          git pull && ./deploy.sh
# Chạy lại bao nhiêu lần cũng được.
set -euo pipefail

DOMAIN="${DOMAIN:-sdg-yep-2026.gdcv.site}"
DEFAULT_PORT=9999
APP_NAME=yep
NGINX_CONF="/etc/nginx/sites-available/${DOMAIN}.conf"

cd "$(dirname "$0")"

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31mLỖI: %s\033[0m\n' "$*" >&2; exit 1; }

step "Kiểm tra công cụ"
for cmd in node npm pm2 nginx sudo; do
  command -v "$cmd" >/dev/null || die "thiếu '$cmd'. Cài trước rồi chạy lại (pm2: sudo npm i -g pm2)."
done
echo "node $(node -v), pm2 $(pm2 -v)"

step "File .env"
if [[ ! -f .env ]]; then
  cp .env.example .env
  secret="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  sed -i.bak \
    -e "s|^PORT=.*|PORT=${DEFAULT_PORT}|" \
    -e "s|^PUBLIC_URL=.*|PUBLIC_URL=https://${DOMAIN}|" \
    -e "s|^ADMIN_SECRET=.*|ADMIN_SECRET=${secret}|" \
    .env
  rm -f .env.bak
  echo "Đã tạo .env (PORT=${DEFAULT_PORT}, PUBLIC_URL=https://${DOMAIN}, ADMIN_SECRET ngẫu nhiên)."
else
  echo ".env đã có, giữ nguyên."
fi
PORT="$(grep -E '^PORT=' .env | tail -n1 | cut -d= -f2 | tr -d '[:space:]"'"'"'' || true)"
PORT="${PORT:-3000}"
echo "App chạy ở cổng ${PORT}."

step "Cài thư viện và build"
npm ci
npm run build

step "Cấu hình nginx (${DOMAIN} -> 127.0.0.1:${PORT})"
sudo tee "$NGINX_CONF" >/dev/null <<EOF
server {
    listen 80;
    server_name ${DOMAIN};
    # Realtime stream for the projector and /boss (Server-Sent Events): no buffering, long-lived.
    location = /api/events {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_set_header Host \$host;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }
    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
if [[ -d /etc/nginx/sites-enabled ]]; then
  sudo ln -sf "$NGINX_CONF" "/etc/nginx/sites-enabled/${DOMAIN}.conf"
else
  # CentOS/RHEL không có sites-enabled: dùng conf.d
  sudo ln -sf "$NGINX_CONF" "/etc/nginx/conf.d/${DOMAIN}.conf"
fi
sudo nginx -t
sudo systemctl reload nginx

step "Khởi động app bằng pm2"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME"
else
  pm2 start ecosystem.config.cjs
fi
pm2 save

step "Kiểm tra"
ok=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/api/config"; then ok=1; break; fi
  sleep 1
done
[[ -n "$ok" ]] || die "app không trả lời ở cổng ${PORT}. Xem: pm2 logs ${APP_NAME}"
echo "App OK tại http://127.0.0.1:${PORT}"

cat <<EOF

Xong. Còn lại trên Cloudflare (chỉ làm 1 lần):
  - DNS: bản ghi A 'sdg-yep-2026' -> IP server, bật đám mây cam (Proxied)
  - SSL/TLS: Flexible (hoặc Configuration Rule riêng cho ${DOMAIN})
Sau đó mở: https://${DOMAIN}
Tự chạy lại khi reboot (1 lần): pm2 startup  -> copy lệnh sudo nó in ra và chạy.
EOF
