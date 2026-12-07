#!/usr/bin/env bash
# Build the images here, ship them to the VPS, migrate, restart.
#   deploy/deploy.sh              # all images
#   SKIP_BUILD=1 deploy/deploy.sh # ship what is already built
#   WITH_AI=1 deploy/deploy.sh    # also the ai-service image (`ai` profile)
set -euo pipefail
HOST=${DEPLOY_HOST:-voxelrank}
DIR=/opt/billanta
SITE_URL=${SITE_URL:-https://billanta.com}
cd "$(dirname "$0")/.."

if [ -z "${SKIP_BUILD:-}" ]; then
  docker build -q -f apps/backend/Dockerfile --target runtime -t billanta-backend:latest .
  docker build -q -f apps/backend/Dockerfile --target migrate -t billanta-migrate:latest .
  docker build -q -f apps/frontend/Dockerfile --build-arg NEXT_PUBLIC_SITE_URL="$SITE_URL" \
    --build-arg NEXT_PUBLIC_CONTACT_EMAIL="${NEXT_PUBLIC_CONTACT_EMAIL:-}" \
    --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY="${NEXT_PUBLIC_TURNSTILE_SITE_KEY:-}" -t billanta-frontend:latest .
  if [ -n "${WITH_AI:-}" ]; then docker build -q -f apps/ai-service/Dockerfile -t billanta-ai:latest .; fi
fi
IMAGES="billanta-backend:latest billanta-migrate:latest billanta-frontend:latest"
if [ -n "${WITH_AI:-}" ]; then IMAGES="$IMAGES billanta-ai:latest"; fi

echo "uploading images…"
docker save $IMAGES | gzip -1 | ssh "$HOST" 'gunzip | docker load -q'

echo "uploading compose files…"
tar czf - deploy docker/postgres .env.example | ssh "$HOST" "mkdir -p $DIR && tar xzf - -C $DIR && chmod +x $DIR/deploy/*.sh"
ssh "$HOST" "[ -e $DIR/.env ] || $DIR/deploy/init-env.sh '$SITE_URL'"
# Renamed keys in an existing .env (no-op once done): ai-service reads
# WHATSAPP_WEBHOOK_VERIFY_TOKEN, older .env files had WHATSAPP_VERIFY_TOKEN.
ssh "$HOST" "sed -i 's/^WHATSAPP_VERIFY_TOKEN=/WHATSAPP_WEBHOOK_VERIFY_TOKEN=/' $DIR/.env"

ssh "$HOST" "cd $DIR && C='docker compose -f deploy/docker-compose.prod.yml --env-file .env' \
  && \$C up -d postgres redis && \$C run --rm migrate && \$C up -d --remove-orphans && \$C ps \
  && docker image rm -f billanta-migrate:latest >/dev/null"
# The migrate image (~2.6 GB unpacked) is only needed above and is shipped
# again on every deploy, so it is not kept on the small VPS disk.
git rev-parse --short HEAD | ssh "$HOST" "cat > $DIR/.deployed_sha"
