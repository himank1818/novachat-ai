# NovaChat Native Android Companion App

A lightweight Kotlin + WebView Android Studio project that wraps **NovaChat AI** and runs the native Android Command & Telemetry Bridge directly on your phone (no Termux required).

## Features
- Opens `http://192.168.1.81:5173` inside an Android app with mic/voice & file permissions.
- **Pair Bridge** button exchanges your 6-digit pairing code and polls `/api/phone/poll`.
- Executes native Android intents & hardware actions:
  - Calls (`ACTION_DIAL`), SMS (`ACTION_SENDTO`), WhatsApp, App Launch, Alarms (`ACTION_SET_ALARM`), Timers (`ACTION_SET_TIMER`), Google Maps (`geo:`), Flashlight (`CameraManager.setTorchMode`), and Push Notifications (`NotificationCompat`).
- Pushes live battery % and charging telemetry to `/api/phone/telemetry`.
- Supports Android **Share Sheet** (`ACTION_SEND`) to share links/text into NovaChat.

## How to Run on Your Phone
1. Open **Android Studio** → **Open** → select `c:\Users\himan\OneDrive\Desktop\bot\android-companion`.
2. Let Gradle sync.
3. Connect your Android phone via USB (with USB Debugging enabled) or Wireless Debugging, then click **Run ▶**.
4. Tap **Pair Bridge** in the app bar and enter the 6-digit code from the **Phone** modal in NovaChat AI.
