# Android Phone Integration Guide (Same Wi-Fi & Remote HTTPS)

NovaChat AI integrates with your personal Android phone in **three layers**:

---

## Layer 1: Mobile PWA App (Same Wi-Fi)
1. Ensure your PC and Android phone are on the **same Wi-Fi** (e.g., PC IP `192.168.1.81`).
2. Open **Google Chrome** on your Android phone and visit:
   `http://192.168.1.81:5173` *(or scan the QR code inside the **Phone** modal)*
3. Tap Chrome menu (`⋮`) → **Add to Home screen** / **Install app**.
4. Chat commands like `"Call Mom"`, `"WhatsApp Rahul saying Hi"`, `"Open YouTube"`, or `"Directions to India Gate in Maps"` show a **Phone Action Card** with one-tap **Open on Phone**!

---

## Layer 2: Full Android OS Bridge (Alarms, Timers, Flashlight, Wi-Fi, SMS, Battery, Routines)
To execute OS-level commands and stream live battery & notifications from your phone:

### Termux + Termux:API (Free & Open)
1. Install **Termux** and **Termux:API** from F-Droid / GitHub releases and grant permissions.
2. Run in Termux:
   ```bash
   pkg update && pkg install -y curl jq termux-api
   chmod +x termux-bridge.sh
   ./termux-bridge.sh http://192.168.1.81:4000
   ```
3. In NovaChat AI, click **Phone** in the header → **Generate Pairing Code** and enter the 6-digit code in Termux.

---

## Layer 3: Remote Access Outside Home Wi-Fi (4G/5G + HTTPS)
When away from home Wi-Fi (or to enable full HTTPS mic/PWA permissions on Android):
- **Option A — Tailscale (Private Mesh VPN, Recommended)**:
  1. Install **Tailscale** on Windows PC and Android Phone.
  2. Open `http://<tailscale-pc-ip>:5173` from anywhere safely.
- **Option B — Cloudflare Quick Tunnel (Instant HTTPS)**:
  1. Run on PC: `cloudflared tunnel --url http://localhost:5173`
  2. Open the generated `https://*.trycloudflare.com` URL on your phone (full HTTPS + mic + PWA install!).
