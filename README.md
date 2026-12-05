# NovaChat AI — Modern Full-Stack AI Chatbot App

A fast, accessible, responsive AI chatbot web application built with **React + TypeScript + Vite** (frontend) and **Node.js + Express + SQLite** (backend), featuring real-time SSE streaming, multimodal uploads (images, documents, audio), voice input & text-to-speech, multiple AI models & personas, guest mode, authentication, and a built-in **Mock Mode** when external API keys are not configured.

---

## 1. Assumptions (Shuru Karne Se Pehle)

1. **Runtime & Environment**: Node.js LTS (>= 22.5, tested on v26 LTS) is used so both backend and frontend run with zero native C++ build dependencies (using Node's built-in `node:sqlite` and `node:crypto` `scrypt`).
2. **Mock Mode Default**: Because external AI provider API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`) may not be available in local/evaluation environments, the backend automatically activates **Mock Mode** whenever no API key is set (or `AI_MODE=mock`). Mock Mode is clearly labeled in the UI and simulates realistic token streaming, code blocks, tables, image analysis, document summarization, and audio transcription.
3. **Authentication & Privacy**: Session tokens are stored in **`httpOnly`, `SameSite=Lax` cookies** rather than `localStorage` so frontend JavaScript cannot accidentally leak JWTs via XSS.
4. **Password Reset in Local/Demo Mode**: Since no external SMTP email server is assumed, requesting a password reset generates a secure hashed one-time reset token on the backend, logs it to the server console, and in development/mock mode returns a dev preview code so the full password-reset flow can be tested end-to-end.
5. **Voice & TTS**: Browser Web Speech API (`SpeechRecognition` & `speechSynthesis`) is used first for low-latency voice input and read-aloud, with graceful fallback to backend audio upload transcription (`/api/files/transcribe`) and clear permission-denied/unsupported UI states.
6. **File Storage**: Uploaded files are validated by extension, MIME type, and file size (max 10 MB), renamed to random UUIDs, stored in `backend/uploads/` outside any public static folder, and served only after verifying the authenticated user owns the file.

---

## 2. Architecture, User Flows & Data Model

### System Architecture
- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite SPA. Communicates exclusively with `/api/*` (proxied to `http://localhost:4000` during development). Never holds any AI provider API keys or secrets.
- **Backend (`backend/`)**: Express + TypeScript REST & SSE API. Manages auth, validation (`zod`), rate limiting (`express-rate-limit`), security headers (`helmet`), SQLite persistence (`node:sqlite`), file parsing, and AI provider routing (`OpenAI` / `Gemini` / `Mock Mode`).

### Core User Flows
1. **Onboarding & Auth Flow**:
   - User lands on chat workspace → can click **"Continue as Guest"** (instant ephemeral account) OR **Sign Up / Log In** (or click **"Use Demo Account"** on login screen) → or **Forgot Password → Reset Password**.
   - Guest users see a clear banner with options to **Upgrade to Full Account** (preserving their guest chats) or export data.
2. **Chat & Streaming Flow**:
   - Select model & persona/system prompt → type message or attach image/doc/audio or dictate via mic → POST `/api/chats/:id/messages/stream` → server validates input, saves user message, streams assistant chunks via SSE → client renders Markdown, GFM tables, and syntax-highlighted code in real time.
   - User can click **Stop** (aborts SSE, persists partial text), **Regenerate**, **Copy**, **Read Aloud (TTS)**, **Thumbs Up/Down**, or **Report**.
3. **Chat Organization & Settings Flow**:
   - Search chats by title/content, pin/unpin, rename, delete, configure per-chat settings (model, persona, custom instructions, temperature, context window), export `.md`/`.json`, or create/revoke a public read-only `/share/:shareId` link.
4. **Account & Privacy Flow**:
   - Update profile, default theme, and default instructions; change password; download complete JSON data archive; or permanently delete account (cascades chats, messages, feedback, and uploaded files).

### SQLite Data Model
- `users`: `id`, `name`, `email`, `password_hash`, `is_guest`, `role`, `default_instructions`, `preferred_theme`, `created_at`, `updated_at`
- `password_resets`: `id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`
- `chats`: `id`, `user_id`, `title`, `model_id`, `persona_id`, `system_prompt`, `temperature`, `max_context_messages`, `is_pinned`, `share_id`, `created_at`, `updated_at`
- `attachments`: `id`, `user_id`, `chat_id`, `original_name`, `stored_name`, `mime_type`, `kind` (`image` | `document` | `audio`), `size_bytes`, `extracted_text`, `transcript`, `created_at`
- `messages`: `id`, `chat_id`, `role` (`user` | `assistant` | `system`), `content`, `model_id`, `attachment_ids_json`, `status` (`complete` | `stopped` | `error`), `feedback` (`up` | `down` | `null`), `created_at`
- `reports`: `id`, `user_id`, `message_id`, `chat_id`, `reason`, `details`, `created_at`

---

## 3. Setup & Run Instructions

### Prerequisites
- Node.js `>= 22.5` (includes `npm` and built-in `node:sqlite`)

### 1. Configure Environment Variables
```bash
cp backend/.env.example backend/.env
```
Edit `backend/.env` if you want to connect a live AI key (`OPENAI_API_KEY` or `GEMINI_API_KEY`). Leave them blank to run in **Mock Mode**.

### 2. Install Dependencies
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 3. Run in Development (Frontend + Backend)
```bash
npm run dev
```
> **Windows PowerShell note:** If PowerShell blocks `npm.ps1` due to execution policy, use `npm.cmd run dev` (or Command Prompt).
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`

### 4. Run Tests & Typechecks
```bash
npm test
npm run build
```

### Demo Account
- **Email**: `demo@novachat.local`
- **Password**: `DemoPass123!`
- Or click **"Continue as Guest"** / **"Fill Demo Credentials"** directly in the UI.
