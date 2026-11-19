#!/bin/bash
# Parse TLS proxy configuration without binding ports or requesting certificates.
set -euo pipefail
stage=$(mktemp -d)
chmod 700 "$stage"
trap 'rm -rf -- "$stage"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=www.vestaww.shop \
  -keyout "$stage/key.pem" -out "$stage/cert.pem" >/dev/null 2>&1
sed -e "s|/etc/letsencrypt/live/www.vestaww.shop/fullchain.pem|$stage/cert.pem|" \
    -e "s|/etc/letsencrypt/live/www.vestaww.shop/privkey.pem|$stage/key.pem|" \
    deploy/nginx.conf > "$stage/site.conf"
printf 'error_log stderr; events {} http { include %s/site.conf; }\n' "$stage" > "$stage/nginx.conf"
nginx -t -c "$stage/nginx.conf"
