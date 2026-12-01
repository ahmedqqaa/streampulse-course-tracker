# 🚀 StreamPulse Server Deployment Guide

This guide explains how to copy and deploy StreamPulse to your remote server (Ubuntu, Debian, CentOS, VPS, Cloud instance, or Docker) with **zero dependencies required**.

---

## 📦 What Files to Copy

You have two ready-to-use options already on your Windows Desktop at:
📂 `C:\Users\Ahmed\Desktop\Course-Progress-Tracker`

* **Option A (Single Compressed File - Recommended):**  
  `streampulse-server.tar.gz` (includes your accounts, Excel course, chapters, and server files)
* **Option B (Uncompressed Folder):**  
  The entire `Course-Progress-Tracker` folder.

---

## ⚡ Method 1: Copy via SCP (Fastest, One Command)

From your local computer (PowerShell or Git Bash or WSL):

```bash
# Replace 'root' and 'YOUR_SERVER_IP' with your server user and IP:
scp C:\Users\Ahmed\Desktop\Course-Progress-Tracker\streampulse-server.tar.gz root@YOUR_SERVER_IP:/opt/
```

Then SSH into your server:
```bash
ssh root@YOUR_SERVER_IP

# Create directory and extract
mkdir -p /opt/streampulse
cd /opt/streampulse
tar -xvf /opt/streampulse-server.tar.gz

# Start server
node server.js
```

👉 Open your browser to: **`http://YOUR_SERVER_IP:3000`**

---

## 🐳 Method 2: Deploy with Docker & Docker Compose

If your server has Docker installed:

1. Copy the folder to your server:
   ```bash
   scp -r C:\Users\Ahmed\Desktop\Course-Progress-Tracker root@YOUR_SERVER_IP:/opt/streampulse
   ```
2. SSH into your server:
   ```bash
   ssh root@YOUR_SERVER_IP
   cd /opt/streampulse
   docker compose up -d --build
   ```
3. Done! StreamPulse will run in the background and restart automatically if the server reboots.

---

## 🔄 Method 3: Keep Running 24/7 in Background

### Option 3A: Using PM2 (Recommended)
PM2 keeps your server running forever, restarts on crashes, and boots with your server:
```bash
# 1. Install PM2 globally
npm install -g pm2

# 2. Start StreamPulse
cd /opt/streampulse
pm2 start server.js --name "streampulse"

# 3. Configure auto-start on server reboot
pm2 startup
pm2 save

# Useful PM2 commands:
pm2 status          # Check if running
pm2 logs streampulse # View real-time logs
pm2 restart streampulse # Restart server
```

### Option 3B: Using Built-in Linux systemd
```bash
# 1. Copy the provided service file
sudo cp /opt/streampulse/streampulse.service /etc/systemd/system/

# 2. Enable and start the service
sudo systemctl daemon-reload
sudo systemctl enable --now streampulse

# 3. Check status
sudo systemctl status streampulse
```

---

## 🛡️ Firewall & Port Configuration

Make sure port **3000** is open on your server:

* **Ubuntu / Debian (UFW):**
  ```bash
  sudo ufw allow 3000/tcp
  sudo ufw reload
  ```
* **CentOS / RHEL / AlmaLinux (Firewalld):**
  ```bash
  sudo firewall-cmd --permanent --add-port=3000/tcp
  sudo firewall-cmd --reload
  ```
* **Cloud Providers (AWS / Oracle / DigitalOcean / Hetzner):**  
  Allow incoming TCP traffic on port `3000` in your Cloud Security Group / Firewall settings.

---

## 🌐 (Optional) Connect a Domain with Nginx & Free SSL

If you have a domain (e.g. `tracker.yourdomain.com`):

1. Install Nginx:
   ```bash
   sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
   ```
2. Create config `/etc/nginx/sites-available/streampulse`:
   ```nginx
   server {
       server_name tracker.yourdomain.com;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }
   }
   ```
3. Enable and secure with SSL:
   ```bash
   sudo ln -s /etc/nginx/sites-available/streampulse /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl restart nginx
   sudo certbot --nginx -d tracker.yourdomain.com
   ```
