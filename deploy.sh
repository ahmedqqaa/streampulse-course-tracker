#!/bin/bash
# StreamPulse Quick Server Deployment Script
set -e

echo "=========================================="
echo "🚀 StreamPulse Server Quick Setup"
echo "=========================================="

if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed."
    echo "Install Node.js on Ubuntu/Debian:"
    echo "  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -"
    echo "  sudo apt-get install -y nodejs"
    exit 1
fi

echo "✅ Found Node.js: $(node -v)"
mkdir -p data/users

# Check if pm2 is available for 24/7 background operation
if command -v pm2 &> /dev/null; then
    echo "⚡ Starting with PM2 for 24/7 uptime..."
    pm2 stop streampulse 2>/dev/null || true
    pm2 start server.js --name "streampulse"
    pm2 save
    echo "🎉 StreamPulse is running 24/7 with PM2!"
    pm2 status
else
    echo "🚀 Starting server with Node directly..."
    echo "💡 Tip: Install PM2 with 'npm install -g pm2' to run 24/7 in background."
    node server.js
fi
