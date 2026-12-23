#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-4173}"
export PORT

if [ ! -d dist ]; then
  npm run build
fi

LAN_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || true)"
if [ -z "$LAN_IP" ]; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
fi

echo "Kompyuter:               http://localhost:${PORT}/"
if [ -n "$LAN_IP" ]; then
  echo "Telefon (mahalliy Wi-Fi): http://${LAN_IP}:${PORT}/"
fi

exec node server/index.mjs
