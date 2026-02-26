# Architecture

## Goals

- Low-latency realtime Q&A + message wall
- Host moderation controls and auditability (eventually)
- CN-first UX, but keep i18n-friendly code structure

## Components

### Web (`apps/web`)

- Vue 3 + Vite + TypeScript
- Client connects to API via REST (admin-ish) and Socket.IO (live interactions)

### API (`apps/api`)

- Fastify REST endpoints
- Socket.IO for realtime room interactions
- Current storage: in-memory (MVP only)
- Next step: Postgres + Prisma + Redis

### Shared Contracts (`packages/shared`)

- Types for payloads and events
- Must remain backward compatible when possible (version or feature gates later)

## Trust & Safety (MVP)

- Rate limiting per participant token (in-memory counter)
- Simple banned word filter (placeholder)
- Pre-moderation mode (`preModeration=true`) routes messages to `pending`
