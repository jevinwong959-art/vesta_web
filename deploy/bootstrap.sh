#!/bin/bash
# Fresh Ubuntu 24.04 host only. Leaves the web entry point stopped.
set -euo pipefail
test "$(id -u)" = 0
. /etc/os-release
test "$ID" = ubuntu && test "$VERSION_ID" = 24.04
test "$(uname -m)" = x86_64
if systemctl is-active --quiet nginx; then
  echo 'Refusing to bootstrap over an existing web service' >&2
  exit 1
fi
systemctl mask nginx.service
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=l
apt-get update
apt-get -o DPkg::Lock::Timeout=300 install -y ca-certificates curl xz-utils postgresql nginx certbot fonts-noto-cjk
systemctl unmask nginx.service
systemctl disable --now nginx.service
systemctl enable --now postgresql.service
getent passwd vesta >/dev/null || useradd --system --create-home --home-dir /var/lib/vesta --shell /usr/sbin/nologin vesta
install -d -m 755 /opt/vesta/releases
install -d -m 700 /etc/vesta
install -d -o vesta -g vesta -m 700 /var/lib/vesta/uploads /var/lib/vesta/backups
install -d -m 755 /var/www/acme

stage=$(mktemp -d)
cd "$stage"
curl --silent --show-error --fail --location --retry 2 --max-time 120 https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o SHASUMS256.txt
archive=$(awk '$2 ~ /^node-v24\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz$/ {print $2}' SHASUMS256.txt)
test -n "$archive"
curl --silent --show-error --fail --location --retry 2 --max-time 300 "https://nodejs.org/dist/latest-v24.x/$archive" -o "$archive"
grep " $archive\$" SHASUMS256.txt | sha256sum -c -
tar -xJf "$archive" -C /opt
node_dir="/opt/${archive%.tar.xz}"
ln -sfn "$node_dir/bin/node" /usr/local/bin/node
ln -sfn "$node_dir/bin/npm" /usr/local/bin/npm
ln -sfn "$node_dir/bin/npx" /usr/local/bin/npx
npm install -g --prefix /usr/local pnpm@11.25.0

curl --silent --show-error --fail --location --retry 2 --max-time 300 https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o chrome.deb
apt-get -o DPkg::Lock::Timeout=300 install -y ./chrome.deb
node --version
pnpm --version
google-chrome-stable --version
runuser -u postgres -- psql -Atc 'SHOW listen_addresses'
ss -lnt
echo 'Bootstrap complete; nginx is stopped; application is not initialized.'
