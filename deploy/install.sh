#!/usr/bin/env bash
# Installs or updates Algorithm Atlas on a Debian server with nginx.
# Run as root from the directory deploy.sh copied over:
#   bash install.sh
# Safe to run repeatedly. Each run becomes a new release; "current" is switched
# atomically, and the previous three releases are kept for rollback.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP_DIR=/var/www/algorithm-atlas
RELEASE="$APP_DIR/releases/$(date +%Y%m%d-%H%M%S)"

if [[ $EUID -ne 0 ]]; then
  echo "Run this as root (for example via 'su -')." >&2
  exit 1
fi
if [[ ! -f "$HERE/dist/index.html" ]]; then
  echo "No dist/ next to this script. Run deploy.sh from the project first." >&2
  exit 1
fi

command -v nginx >/dev/null || { apt-get update && apt-get install -y nginx; }

mkdir -p "$RELEASE"
cp -r "$HERE/dist/." "$RELEASE/"
chown -R root:root "$RELEASE"
find "$RELEASE" -type d -exec chmod 755 {} +
find "$RELEASE" -type f -exec chmod 644 {} +

install -m 644 "$HERE/nginx/algorithm-atlas-headers.conf" /etc/nginx/snippets/algorithm-atlas-headers.conf
install -m 644 "$HERE/nginx/algorithm-atlas.conf" /etc/nginx/sites-available/algorithm-atlas.conf
ln -sfn /etc/nginx/sites-available/algorithm-atlas.conf /etc/nginx/sites-enabled/algorithm-atlas.conf

# Switch "current" in one rename so no request ever sees a half-copied site.
ln -sfn "$RELEASE" "$APP_DIR/current.next"
mv -T "$APP_DIR/current.next" "$APP_DIR/current"

nginx -t
systemctl reload nginx

# Keep the newest three releases.
ls -1dt "$APP_DIR"/releases/* | tail -n +4 | xargs -r rm -rf

echo "Serving $(basename "$RELEASE") on 127.0.0.1:8081."
echo "Check: curl -sI -H 'Host: atlas.algotricks.com' http://127.0.0.1:8081/ | head -5"
