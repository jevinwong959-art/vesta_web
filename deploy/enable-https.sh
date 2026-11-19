#!/bin/bash
# Requires user approval of public exposure and Let's Encrypt terms first.
set -euo pipefail
test "$(id -u)" = 0
cd /opt/vesta/current
test -f /etc/vesta/runtime.env
install -d -m 755 /var/www/acme
cat > /etc/nginx/sites-available/vesta-acme <<'NGINX'
server {
    listen 80;
    server_name www.vestaww.shop;
    access_log off;
    location /.well-known/acme-challenge/ { root /var/www/acme; }
    location / { return 503; }
}
NGINX
if test -L /etc/nginx/sites-enabled/default; then unlink /etc/nginx/sites-enabled/default; fi
test ! -e /etc/nginx/sites-enabled/vesta || { echo 'Vesta entry already configured; inspect before replacing'; exit 1; }
ln -s /etc/nginx/sites-available/vesta-acme /etc/nginx/sites-enabled/vesta
nginx -t
systemctl enable --now nginx
contact_email=$(node --env-file=/etc/vesta/runtime.env -p 'process.env.MAIL_FROM')
certbot certonly --webroot -w /var/www/acme -d www.vestaww.shop \
    --non-interactive --agree-tos --email "$contact_email"
install -m 644 deploy/nginx.conf /etc/nginx/sites-available/vesta
ln -sfn /etc/nginx/sites-available/vesta /etc/nginx/sites-enabled/vesta
nginx -t
systemctl reload nginx
install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nnginx -t && systemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/vesta-nginx
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/vesta-nginx
systemctl enable --now certbot.timer
openssl x509 -in /etc/letsencrypt/live/www.vestaww.shop/fullchain.pem -noout -subject -dates
echo 'HTTPS enabled; renewal timer and nginx reload hook installed.'
