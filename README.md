# HiVibe

CN-first Slido-like audience interaction app (message wall, Q&A, polls, lottery/games).

## Monorepo

- Web: `apps/web` (Vue 3 + Vite)
- API: `apps/api` (Fastify + Socket.IO)
- Shared: `packages/shared` (TypeScript contracts)

## Local Dev

```bash
npm install
```

In two terminals:

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Ports:

- API: http://localhost:5174
- Web: http://localhost:5173

See `AGENTS.md` for product/engineering rules.
