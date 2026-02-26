# AGENTS.md

This repository is a Slido-like audience interaction app (CN-first) built with TypeScript.

## Repo Layout

- `apps/web`: Vue 3 + Vite (attendee + host UI)
- `apps/api`: Fastify + Socket.IO (REST + realtime)
- `packages/shared`: Shared TypeScript types (socket/REST payloads)
- `docs`: Architecture, protocol, and delivery plan

## Product Rules (Non-negotiable)

- Anonymous by default: attendees join with event code + display name.
- Optional “require login” per event: when enabled, anonymous join must be rejected.
  - For now, `requireLogin=true` blocks join with `LOGIN_REQUIRED`.
  - A real login provider (WeChat/phone/email/SSO) can be added later.

## Engineering Constraints

- TypeScript `strict` everywhere; no type error suppression (`as any`, `@ts-ignore`, `@ts-expect-error`).
- Prefer small, focused changes; avoid refactors while implementing a feature.
- Realtime writes must use Socket.IO acks (client gets deterministic success/failure).
- Shared contracts live in `packages/shared` and must be reused by both web and api.

## Local Dev

From repo root:

```bash
npm install
```

Run API:

```bash
npm run dev:api
```

Run Web:

```bash
npm run dev:web
```

Default ports:

- API: `http://localhost:5174`
- Web: `http://localhost:5173`

## Realtime Protocol

See `docs/REALTIME_PROTOCOL.md`.

## Delivery Plan

See `docs/DELIVERY_PLAN.md`.
