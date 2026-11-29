#!/usr/bin/env bash
# RentReady AI — Google Cloud Always Free (e2-micro) Relay Installer
# Installs Node.js 22, pnpm, Caddy (automatic Let's Encrypt HTTPS via <IP>.nip.io),
# and configures @rentready/applink-relay as a hardened systemd service bound to 127.0.0.1:8788.
#
# Usage on Ubuntu 24.04 GCP VM:
#   sudo bash install-vm.sh

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run as root: sudo bash install-vm.sh"
  exit 1
fi

REPO_URL="${REPO_URL:-https://github.com/sisayeedcse/RentReady-AI.git}"
INSTALL_DIR="/opt/rentready"
RELAY_DIR="${INSTALL_DIR}/services/applink-relay"
ENV_FILE="${RELAY_DIR}/.env"

# Detect public static IPv4 (works on Azure, GCP, DigitalOcean, AWS, or any Linux VPS)
STATIC_IP="$(curl -fsS --connect-timeout 3 https://api.ipify.org || curl -fsS --connect-timeout 2 -H 'Metadata:true' 'http://169.254.169.254/metadata/instance/network/interface/0/ipv4/ipAddress/0/publicIpAddress?api-version=2021-02-01&format=text')"
if [[ ! "${STATIC_IP}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "ERROR: Could not detect a valid public IPv4 address (got: '${STATIC_IP}')."
  exit 1
fi

DOMAIN="${RELAY_DOMAIN:-${STATIC_IP}.nip.io}"

echo "==> Detected Static IPv4: ${STATIC_IP}"
echo "==> Configuring HTTPS Domain: https://${DOMAIN}"

# 1. Base packages + Caddy (auto HTTPS)
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

corepack enable
corepack prepare pnpm@10.33.0 --activate

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

# 2. Dedicated unprivileged service user
if ! id -u rentready >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/rentready --shell /usr/sbin/nologin rentready
fi

# 3. Clone or update repository and install relay dependencies only
if [[ -d "${INSTALL_DIR}/.git" ]]; then
  git -C "${INSTALL_DIR}" fetch --depth=1 origin main
  git -C "${INSTALL_DIR}" reset --hard origin/main
else
  git clone --depth=1 "${REPO_URL}" "${INSTALL_DIR}"
fi

cd "${INSTALL_DIR}"
pnpm install --frozen-lockfile --filter @rentready/applink-relay...

# 4. Create locked-down .env template if not already present
if [[ ! -f "${ENV_FILE}" ]]; then
  cat > "${ENV_FILE}" <<'EOF'
NODE_ENV=production
PORT=8788
RELAY_HOST=127.0.0.1
RELAY_SHARED_SECRET=
APPLINK_APPLICATION_ID=APP_019181
APPLINK_PASSWORD=
EOF
fi

chown -R rentready:rentready "${INSTALL_DIR}"
chmod 600 "${ENV_FILE}"

# 5. Systemd unit (binds strictly to 127.0.0.1:8788 behind Caddy TLS)
cat > /etc/systemd/system/rentready-relay.service <<EOF
[Unit]
Description=RentReady Banglalink AppLink Fixed-IP Relay
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=rentready
Group=rentready
WorkingDirectory=${RELAY_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${RELAY_DIR}/node_modules/.bin/tsx src/server.ts
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/rentready

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable rentready-relay.service

# 6. Caddy automatic HTTPS reverse proxy -> 127.0.0.1:8788
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
  encode gzip
  reverse_proxy 127.0.0.1:8788
}
EOF

systemctl enable caddy
systemctl restart caddy

echo ""
echo "=================================================================="
echo "Setup complete!"
echo "Static IPv4 to whitelist in AppLink : ${STATIC_IP}"
echo "Relay HTTPS URL for Cloudflare      : https://${DOMAIN}"
echo ""
echo "NEXT STEP: Edit ${ENV_FILE} and fill in:"
echo "  - RELAY_SHARED_SECRET (must match your Cloudflare Worker secret)"
echo "  - APPLINK_APPLICATION_ID=APP_019181"
echo "  - APPLINK_PASSWORD (your AppLink API Key)"
echo ""
echo "Then start the relay:"
echo "  sudo nano ${ENV_FILE}"
echo "  sudo systemctl restart rentready-relay"
echo "  curl -s https://${DOMAIN}/health"
echo "=================================================================="
