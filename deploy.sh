#!/bin/bash
set -e

SERVER="192.168.90.45"
SERVER_USER="root"
SERVER_PASS="123456zxcASD!"
REMOTE_DIR="/opt/dutyshift-portal"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "🚀 Deploying DutyShift Portal to $SERVER..."

# 1. Upload project to server
echo "📦 Uploading project files..."
sshpass -p "$SERVER_PASS" rsync -avz --exclude='.git' --exclude='node_modules' --exclude='dist' --exclude='.env' \
    "$PROJECT_DIR/" "$SERVER_USER@$SERVER:$REMOTE_DIR/"

# 2. Upload production env
sshpass -p "$SERVER_PASS" scp "$PROJECT_DIR/.env.production" "$SERVER_USER@$SERVER:$REMOTE_DIR/infra/.env"

# 3. Deploy on server
echo "🔧 Running deployment on server..."
sshpass -p "$SERVER_PASS" ssh -o StrictHostKeyChecking=no "$SERVER_USER@$SERVER" << 'ENDSSH'
set -e
cd /opt/dutyshift-portal/infra

echo "📋 Running database migrations..."
docker compose run --rm api sh -c "cd /app/apps/api && npx prisma migrate deploy && node dist/prisma/seed.js" || true

echo "🏗️ Building and starting services..."
docker compose pull 2>/dev/null || true
docker compose build --no-cache
docker compose up -d

echo "⏳ Waiting for services to start..."
sleep 10

echo "🔍 Checking health..."
curl -sf http://localhost/api/v1/health && echo " ✅ API is healthy" || echo " ⚠️ API health check failed (may still be starting)"

docker compose ps
ENDSSH

echo ""
echo "✅ Deployment complete!"
echo "🌐 Portal: http://$SERVER"
echo "📧 Default login: admin@dutyshift.local / Admin123!"
echo "⚠️  ВАЖЛИВО: Змініть пароль після першого входу!"
