import Fastify from "fastify";
import cors from "@fastify/cors";
import { Server } from "socket.io";
import { z } from "zod";
import { randomUUID } from "node:crypto";

import type {
  ClientToServerEvents,
  CreateMessageAck,
  CreateMessagePayload,
  Event,
  EventCode,
  JoinEventAck,
  JoinEventPayload,
  Message,
  ParticipantToken,
  ServerToClientEvents,
  UpvoteMessageAck,
  UpvoteMessagePayload
} from "@hivibe/shared";

type Participant = {
  id: string;
  displayName: string;
  token: ParticipantToken;
  createdAt: number;
  mutedUntil?: number;
};

type InMemoryEventState = {
  event: Event;
  participantsByToken: Map<ParticipantToken, Participant>;
  messages: Message[];
  upvotesByMessageId: Map<string, Set<string>>; // messageId -> participantId set
  rateLimitByToken: Map<ParticipantToken, { windowStartMs: number; count: number }>;
};

const PORT = Number(process.env.PORT ?? 5174);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? "*";

const DISPLAY_NAME_MAX = 32;
const MESSAGE_MAX = 280;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_MESSAGES_PER_WINDOW = 4;

const bannedWords = ["spam", "广告"]; // placeholder; move to DB/config later

function nowMs() {
  return Date.now();
}

function normalizeText(input: string) {
  return input
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function containsBannedWord(input: string) {
  const normalized = normalizeText(input);
  return bannedWords.some((w) => normalized.includes(normalizeText(w)));
}

function makeEventCode(): EventCode {
  // Avoid ambiguous chars (0/O, 1/I)
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function makeId(prefix: string) {
  return `${prefix}_${randomUUID()}`;
}

const events = new Map<EventCode, InMemoryEventState>();

const createEventBodySchema = z.object({
  title: z.string().trim().min(1).max(80),
  settings: z
    .object({
      requireLogin: z.boolean().optional(),
      preModeration: z.boolean().optional()
    })
    .optional()
});

function getOrCreateRateCounter(state: InMemoryEventState, token: ParticipantToken) {
  const existing = state.rateLimitByToken.get(token);
  if (!existing) {
    const counter = { windowStartMs: nowMs(), count: 0 };
    state.rateLimitByToken.set(token, counter);
    return counter;
  }
  return existing;
}

function bumpMessageRate(state: InMemoryEventState, token: ParticipantToken): boolean {
  const counter = getOrCreateRateCounter(state, token);
  const t = nowMs();
  if (t - counter.windowStartMs > RATE_WINDOW_MS) {
    counter.windowStartMs = t;
    counter.count = 0;
  }
  counter.count += 1;
  return counter.count <= RATE_MAX_MESSAGES_PER_WINDOW;
}

function mustGetState(code: EventCode) {
  return events.get(code);
}

function mustGetParticipant(state: InMemoryEventState, token: ParticipantToken) {
  return state.participantsByToken.get(token);
}

function roomForEvent(code: EventCode) {
  return `event:${code}`;
}

async function main() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: CORS_ORIGIN });

  app.get("/health", async () => ({ ok: true }));

  app.post("/api/events", async (req, reply) => {
    const parsed = createEventBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ ok: false, error: "INVALID_BODY" });
    }

    const code = makeEventCode();
    const event: Event = {
      code,
      title: parsed.data.title,
      settings: {
        requireLogin: parsed.data.settings?.requireLogin ?? false,
        preModeration: parsed.data.settings?.preModeration ?? false
      },
      createdAt: nowMs()
    };

    const state: InMemoryEventState = {
      event,
      participantsByToken: new Map(),
      messages: [],
      upvotesByMessageId: new Map(),
      rateLimitByToken: new Map()
    };

    events.set(code, state);
    return reply.send({ ok: true, event });
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
    cors: { origin: CORS_ORIGIN }
  });

  io.on("connection", (socket) => {
    socket.on("event:join", (payload: JoinEventPayload, ack: (res: JoinEventAck) => void) => {
      const code = payload.code;
      const state = mustGetState(code);
      if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });

      if (state.event.settings.requireLogin) {
        return ack({ ok: false, error: "LOGIN_REQUIRED" });
      }

      const displayName = payload.displayName.trim();
      if (!displayName || displayName.length > DISPLAY_NAME_MAX) {
        return ack({ ok: false, error: "INVALID_DISPLAY_NAME" });
      }

      // token reuse: best-effort rejoin
      if (payload.token) {
        const existing = state.participantsByToken.get(payload.token);
        if (existing) {
          socket.join(roomForEvent(code));
          return ack({
            ok: true,
            event: state.event,
            participant: { id: existing.id, displayName: existing.displayName, token: existing.token },
            messages: state.messages
          });
        }
      }

      const token = randomUUID();
      const participant: Participant = {
        id: makeId("p"),
        displayName,
        token,
        createdAt: nowMs()
      };
      state.participantsByToken.set(token, participant);
      socket.join(roomForEvent(code));

      return ack({
        ok: true,
        event: state.event,
        participant: { id: participant.id, displayName: participant.displayName, token: participant.token },
        messages: state.messages
      });
    });

    socket.on(
      "message:create",
      (payload: CreateMessagePayload, ack: (res: CreateMessageAck) => void) => {
        const state = mustGetState(payload.code);
        if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });

        const participant = mustGetParticipant(state, payload.token);
        if (!participant) return ack({ ok: false, error: "UNAUTHORIZED" });

        const content = payload.content.trim();
        if (!content || content.length > MESSAGE_MAX) return ack({ ok: false, error: "INVALID_CONTENT" });
        if (containsBannedWord(content)) return ack({ ok: false, error: "CONTENT_BLOCKED" });
        if (!bumpMessageRate(state, payload.token)) return ack({ ok: false, error: "RATE_LIMITED" });

        const message: Message = {
          id: makeId("m"),
          eventCode: payload.code,
          kind: payload.kind,
          content,
          status: state.event.settings.preModeration ? "pending" : "approved",
          upvotes: 0,
          createdAt: nowMs(),
          createdBy: {
            participantId: participant.id,
            displayName: participant.displayName
          }
        };

        state.messages.push(message);
        io.to(roomForEvent(payload.code)).emit("event:message:created", message);
        return ack({ ok: true, message });
      }
    );

    socket.on(
      "message:upvote",
      (payload: UpvoteMessagePayload, ack: (res: UpvoteMessageAck) => void) => {
        const state = mustGetState(payload.code);
        if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });
        const participant = mustGetParticipant(state, payload.token);
        if (!participant) return ack({ ok: false, error: "UNAUTHORIZED" });

        const msg = state.messages.find((m) => m.id === payload.messageId);
        if (!msg) return ack({ ok: false, error: "MESSAGE_NOT_FOUND" });

        const set = state.upvotesByMessageId.get(msg.id) ?? new Set<string>();
        if (set.has(participant.id)) return ack({ ok: false, error: "ALREADY_UPVOTED" });
        set.add(participant.id);
        state.upvotesByMessageId.set(msg.id, set);

        msg.upvotes += 1;
        io.to(roomForEvent(payload.code)).emit("event:message:updated", msg);

        return ack({ ok: true, messageId: msg.id, upvotes: msg.upvotes });
      }
    );
  });

  await app.listen({ port: PORT, host: "0.0.0.0" });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
