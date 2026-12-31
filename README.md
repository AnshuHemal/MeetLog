<div align="center">

<a href="https://github.com/AnshuHemal/MeetLog">
  <img src="./public/logo.svg" width="128" height="128" alt="MeetLog Logo" style="border-radius: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.25);" />
</a>

# 🎙️ MeetLog

### **Enterprise AI Meeting Intelligence, High-Precision Transcription & Minutes**

*Transform audio recordings into structured intelligence with multi-lingual speech recognition, speaker diarization, automated action items, and minutes of every meeting.*

<p align="center">
  <a href="https://github.com/AnshuHemal/MeetLog/stargazers"><img src="https://img.shields.io/github/stars/AnshuHemal/MeetLog?style=for-the-badge&color=FFE838&logo=github" alt="Stars" /></a>
  <a href="https://github.com/AnshuHemal/MeetLog/network/members"><img src="https://img.shields.io/github/forks/AnshuHemal/MeetLog?style=for-the-badge&color=00D1FF&logo=github" alt="Forks" /></a>
  <a href="https://github.com/AnshuHemal/MeetLog/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge" alt="License" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Neon_PostgreSQL-00E599?style=for-the-badge&logo=postgresql&logoColor=black" alt="Neon Postgres" />
  <img src="https://img.shields.io/badge/Prisma_ORM-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
</p>

<p align="center">
  <a href="#-overview">Overview</a> •
  <a href="#-key-features">Key Features</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-tech-stack">Tech Stack</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-deployment">Deployment</a> •
  <a href="#-license">License</a>
</p>

</div>

---

## 🌟 Overview

**MeetLog** is a production-grade AI meeting intelligence platform engineered for enterprise workflows. It converts raw audio recordings into high-fidelity transcripts, timestamped summaries, speaker segments, and automated action items.

Built with **Next.js 16**, **React 19** and **Neon Serverless PostgreSQL**. It transcribes with **Google Gemini** or **Sarvam AI**, and shares the work between as many API keys as you give it.

---

## ✨ Key Features

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                               MEETLOG CORE SUITE                            │
├──────────────────────────────┬──────────────────────────────────────────────┤
│ 🎙️ Meeting Intelligence      │ 🔑 API Keys from the Environment             │
│ • High-accuracy ASR          │ • Google Gemini and Sarvam AI                │
│ • Speaker diarization        │ • Work is shared between all keys            │
│ • Automated action items     │ • Moves on when a key reaches its limit      │
│ • Interactive audio player   │ • One command checks every key               │
└──────────────────────────────┴──────────────────────────────────────────────┘
```

### 1. 🎯 Precision Transcription & AI Intelligence
- **Multi-Lingual Audio Processing**: Native speech-to-text recognition optimized for Indian languages, Hinglish, and global dialects powered by Google Gemini & Sarvam AI.
- **Interactive Audio Workspace**: Custom waveform audio player with synced playback, speed toggles, and volume boosts.
- **Executive Summaries & Tasks**: Instant AI extraction of key discussion points, decisions made, and automated action items.
- **Minutes of Meeting (MOM)**: An AI draft with date, attendees, decisions, open points and tasks with owners. Every point plays the moment it comes from, and can be corrected in place. A final version is locked, kept, and can be downloaded as Word or PDF.
- **Custom Dictionary**: Names and special words that new Gemini transcripts should spell your way.

### 2. 🔑 API Keys from the Environment
Keys are only read from `.env`, and online from the environment variables of your hosting. There is no screen for them.

- **Names:** `GEMINI_API_KEY` is needed. `SARVAM_API_KEY` is only for recordings that should be transcribed by Sarvam AI.
- **Several keys:** Separate them with commas, or number them: `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2` and so on.
- **Limits:** A key that has reached its limit rests for as long as Google asks. A wrong or blocked key is left out, and the log names its variable.
- **Check them:** `npm run keys:check` asks both services about every key, without showing the keys.

### 3. 📱 Installable Mobile App (PWA)
- **Install:** On Android, tap *Install* when MeetLog suggests it. On iPhone, tap *Share* → *Add to Home Screen*. The *More* menu has an *Install app* button too.
- **Made for touch:** Bottom tab bar, swipeable sheets, lock-screen playback controls.
- **Record and share:** The screen stays on while recording. On Android, voice notes, videos and links can be shared straight to MeetLog from other apps.
- **Offline:** Shows its own offline page and reconnects by itself. Meetings are never stored on the device.
- **Notifications:** Tells you when a transcript is ready or has failed, even with the app closed. On iPhone the app has to be on the home screen first.

| What | Where |
| --- | --- |
| Settings, colors and cache names | `src/config/pwa.ts` |
| Install data and home screen shortcuts | `src/app/manifest.ts`, `src/app/launch/route.ts` |
| Service worker | `src/lib/pwa/service-worker.js`, served by `src/app/sw.js/route.ts` |
| Install, update and offline messages | `src/components/pwa/` |
| Notifications | `src/lib/push/` (server), `src/lib/pwa/push-subscription.ts` (device), `src/components/notifications/` |
| Icons and launch screens | Run `npm run pwa:assets` after changing the logo |

To set up notifications, run `npm run push:key`, add the same `VAPID_PRIVATE_KEY` to your hosting settings, and update the database **before** deploying (`npm run db:push`).

The service worker only runs in production builds. To try it locally, use `npm run build` and `npm start`.

---

## 🏗️ System Architecture

```mermaid
graph TD
    A[Client Browser] -->|Next.js App Router| B(MeetLog Web App)
    B -->|Prisma ORM| C[(Neon PostgreSQL)]
    B -->|Recordings| D[(Backblaze B2)]
    B -->|Next free key| E{API Keys from the Environment}
    E -->|Transcripts, Summaries, Minutes & Chat| F[Google Gemini]
    E -->|Transcripts, when chosen| G[Sarvam AI]
    F --> B
    G --> B
```

---

## 💻 Tech Stack

### **Frontend & Application Layer**
- **Framework**: Next.js 16 (App Router, Server Actions, Route Handlers)
- **UI Library**: React 19, Tailwind CSS, Radix UI Primitives, Lucide Icons
- **Animations**: Framer Motion & CSS Micro-Interactions
- **Authentication**: Better-Auth with Multi-Workspace RBAC

### **Database & Infrastructure**
- **Database**: Serverless PostgreSQL via **Neon Cloud**
- **ORM**: Prisma ORM with type-safe schema synchronization
- **Recordings**: Private bucket at Backblaze B2. Browsers upload and play directly, with signed links that expire

---

## 🚀 Quick Start

### Prerequisites
- **Node.js**: `v20+` or `v22+`
- **npm** / **pnpm** / **yarn**

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/AnshuHemal/MeetLog.git
cd MeetLog

# Install Next.js dependencies
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the root directory:
```env
# Public URL
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# Database (Neon PostgreSQL)
DATABASE_URL="postgresql://user:password@host/neondb?sslmode=require"

# Authentication (Better Auth)
BETTER_AUTH_SECRET="your-better-auth-secret"
BETTER_AUTH_URL="http://localhost:3000"

# Phone notifications (create with: npm run push:key)
VAPID_PRIVATE_KEY=""

# OAuth Providers
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GITHUB_CLIENT_ID="your-github-client-id"
GITHUB_CLIENT_SECRET="your-github-client-secret"

# AI services (several keys: separate them with commas)
GEMINI_API_KEY="your-gemini-api-key"
SARVAM_API_KEY=""

# Backblaze B2, which keeps the recordings (the last two come from: npm run storage:setup)
B2_KEY_ID=""
B2_APPLICATION_KEY=""
B2_BUCKET=""
B2_ENDPOINT=""
```

### 3. Run Database Migrations
```bash
npx prisma generate
npx prisma db push
```

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view MeetLog in your browser.

---

## 🌐 Deployment

MeetLog is ready to deploy on modern cloud platforms:

### Deploy to Render or Vercel
1. Push your code to your GitHub repository.
2. Link the repository in **[Render](https://render.com)** or **[Vercel](https://vercel.com)**.
3. Add the values of your `.env` as environment variables there, including `GEMINI_API_KEY`. After changing one, deploy again.
4. Deploy!

---

## 👥 Author

**Anshu Hemal**
- GitHub: [@AnshuHemal](https://github.com/AnshuHemal)
- Repository: [AnshuHemal/MeetLog](https://github.com/AnshuHemal/MeetLog)

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

<p align="center">
  <b>Built with ❤️ and modern web technologies by <a href="https://github.com/AnshuHemal">Anshu Hemal</a>.</b>
</p>
