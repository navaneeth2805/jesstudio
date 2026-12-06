# JesStudio — WF-13 YouTube Video Automation SaaS Platform

Production-ready Next.js + TypeScript + PostgreSQL SaaS platform converted from **WF-13 | AI YouTube Video Automation System**.

## Architecture Highlights

- **Frontend**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS (Glassmorphism dark UI), Framer Motion, Lucide Icons, Recharts.
- **Backend**: Next.js REST API routes (`/api/*`), WF-13 pipeline engine (`src/lib/wf13/engine.ts`), n8n webhook adapter (`src/lib/n8n/adapter.ts`), AES-256-GCM credential encryption (`src/lib/security/crypto.ts`).
- **Database**: 32+ PostgreSQL tables + Row Level Security (`database/migrations/001_init_wf13_schema.sql`), running seamlessly on PostgreSQL/Supabase (`DATABASE_URL`) or zero-config embedded PostgreSQL (`@electric-sql/pglite`).
- **Integrations**: Anthropic Claude, OpenAI, Brave Search API, Google OAuth 2.0 & YouTube Data API v3 (resumable upload + YouTube Analytics), n8n webhooks, FFmpeg local + HTTPS remote rendering, ElevenLabs/OpenAI TTS, Supabase Storage, Gmail/SMTP notifications.

## Setup

1. Copy `.env.example` to `.env.local` and configure required credentials (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, `BRAVE_SEARCH_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, etc.), or configure keys per-user in `/integrations`.
2. Run database migrations:
   ```bash
   npm run db:migrate
   ```
3. Run tests & build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
