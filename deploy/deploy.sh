#!/usr/bin/env bash
# Builds the site and copies it, with the nginx config and installer, to a server.
#   deploy/deploy.sh <ssh-host> [remote-dir]
# Then, on the server as root:  bash <remote-dir>/install.sh
set -euo pipefail

HOST="${1:?usage: deploy/deploy.sh <ssh-host> [remote-dir]}"
REMOTE_DIR="${2:-algorithm-atlas-deploy}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

cd "$ROOT"
npm run build

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -r dist deploy/nginx deploy/install.sh "$STAGE/"

# One tar stream over ssh: same result on every OpenSSH version, one connection.
tar -C "$STAGE" -czf - . | ssh "$HOST" "rm -rf '$REMOTE_DIR' && mkdir -p '$REMOTE_DIR' && tar -xzf - -C '$REMOTE_DIR'"

echo
echo "Copied to $HOST:$REMOTE_DIR. Now, on the server as root:"
echo "  bash ~$(ssh "$HOST" whoami)/$REMOTE_DIR/install.sh"
