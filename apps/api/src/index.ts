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
  ModJoinAck,
  ModJoinPayload,
  ModUpdateMessageAck,
  ModUpdateMessagePayload,
  ModUpdateSettingsAck,
  ModUpdateSettingsPayload,
  Message,
  ModerationStatus,
  RateLimitSettings,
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
  hostKey: string;
  participantsByToken: Map<ParticipantToken, Participant>;
  messages: Message[];
  upvotesByMessageId: Map<string, Set<string>>; // messageId -> participantId set
  rateLimitByToken: Map<ParticipantToken, { windowStartMs: number; count: number }>;
  rateLimitByIp: Map<string, { windowStartMs: number; count: number }>;
};

const PORT = Number(process.env.PORT ?? 5174);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? "*";

const DISPLAY_NAME_MAX = 32;
const MESSAGE_MAX = 280;
const DEFAULT_RATE_LIMIT: RateLimitSettings = {
  windowMs: 10_000,
  maxMessagesPerToken: 4,
  maxMessagesPerIp: 12
};

const bannedWords = ["spam", "广告"]; // placeholder; move to DB/config later

function nowMs() {
  return Date.now();
}

function normalizeForFilter(input: string) {
  // NFKC folds full-width variants, etc.
  // Keep only letters/numbers so users can't bypass filters via punctuation/spacing.
  return input
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function containsBannedWord(input: string) {
  const normalized = normalizeForFilter(input);
  return bannedWords.some((w) => normalized.includes(normalizeForFilter(w)));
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
      preModeration: z.boolean().optional(),
      rateLimit: z
        .object({
          windowMs: z.number().int().min(1000).max(120_000).optional(),
          maxMessagesPerToken: z.number().int().min(1).max(50).optional(),
          maxMessagesPerIp: z.number().int().min(1).max(200).optional()
        })
        .optional()
    })
    .optional()
});

function getOrCreateRateCounter(map: Map<string, { windowStartMs: number; count: number }>, key: string) {
  const existing = map.get(key);
  if (!existing) {
    const counter = { windowStartMs: nowMs(), count: 0 };
    map.set(key, counter);
    return counter;
  }
  return existing;
}

function bumpRate(
  map: Map<string, { windowStartMs: number; count: number }>,
  key: string,
  windowMs: number,
  maxPerWindow: number
): boolean {
  const counter = getOrCreateRateCounter(map, key);
  const t = nowMs();
  if (t - counter.windowStartMs > windowMs) {
    counter.windowStartMs = t;
    counter.count = 0;
  }
  counter.count += 1;
  return counter.count <= maxPerWindow;
}

function pendingCountFor(state: InMemoryEventState) {
  return state.messages.reduce((acc, m) => (m.status === "pending" ? acc + 1 : acc), 0);
}

function emitPendingCount(io: Server<ClientToServerEvents, ServerToClientEvents>, code: EventCode, state: InMemoryEventState) {
  io.to(roomForMod(code)).emit("mod:pendingCount", { code, pendingCount: pendingCountFor(state) });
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

function roomForMod(code: EventCode) {
  return `event:${code}:mod`;
}

function clientIp(socket: { handshake: { address: string } }) {
  return socket.handshake.address;
}

function emitVisibilityChange(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  code: EventCode,
  prev: ModerationStatus,
  next: ModerationStatus,
  message: Message
) {
  if (prev !== "approved" && next === "approved") {
    io.to(roomForEvent(code)).emit("event:message:created", message);
    return;
  }
  if (prev === "approved" && next !== "approved") {
    io.to(roomForEvent(code)).emit("event:message:updated", message);
    return;
  }
  if (prev === "approved" && next === "approved") {
    io.to(roomForEvent(code)).emit("event:message:updated", message);
  }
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
    const hostKey = randomUUID();

    const inputRateLimit = parsed.data.settings?.rateLimit;
    const rateLimit: RateLimitSettings = {
      windowMs: inputRateLimit?.windowMs ?? DEFAULT_RATE_LIMIT.windowMs,
      maxMessagesPerToken: inputRateLimit?.maxMessagesPerToken ?? DEFAULT_RATE_LIMIT.maxMessagesPerToken,
      maxMessagesPerIp: inputRateLimit?.maxMessagesPerIp ?? DEFAULT_RATE_LIMIT.maxMessagesPerIp
    };
    const event: Event = {
      code,
      title: parsed.data.title,
      settings: {
        requireLogin: parsed.data.settings?.requireLogin ?? false,
        preModeration: parsed.data.settings?.preModeration ?? false,
        rateLimit
      },
      createdAt: nowMs()
    };

    const state: InMemoryEventState = {
      event,
      hostKey,
      participantsByToken: new Map(),
      messages: [],
      upvotesByMessageId: new Map(),
      rateLimitByToken: new Map(),
      rateLimitByIp: new Map()
    };

    events.set(code, state);
    return reply.send({ ok: true, event, hostKey });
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
            messages: state.messages.filter((m) => m.status === "approved")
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
        messages: state.messages.filter((m) => m.status === "approved")
      });
    });

    socket.on("mod:join", (payload: ModJoinPayload, ack: (res: ModJoinAck) => void) => {
      const state = mustGetState(payload.code);
      if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });
      if (payload.hostKey !== state.hostKey) return ack({ ok: false, error: "UNAUTHORIZED" });

      socket.join(roomForMod(payload.code));
      return ack({ ok: true, event: state.event, messages: state.messages, pendingCount: pendingCountFor(state) });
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

        const rl = state.event.settings.rateLimit;
        if (!bumpRate(state.rateLimitByToken, payload.token, rl.windowMs, rl.maxMessagesPerToken)) {
          return ack({ ok: false, error: "RATE_LIMITED" });
        }
        const ip = clientIp(socket);
        if (!bumpRate(state.rateLimitByIp, ip, rl.windowMs, rl.maxMessagesPerIp)) {
          return ack({ ok: false, error: "RATE_LIMITED" });
        }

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

        io.to(roomForMod(payload.code)).emit("mod:message:created", message);
        if (message.status === "pending") emitPendingCount(io, payload.code, state);
        if (message.status === "approved") {
          io.to(roomForEvent(payload.code)).emit("event:message:created", message);
        }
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
        if (!msg || msg.status !== "approved") return ack({ ok: false, error: "MESSAGE_NOT_FOUND" });

        const set = state.upvotesByMessageId.get(msg.id) ?? new Set<string>();
        if (set.has(participant.id)) return ack({ ok: false, error: "ALREADY_UPVOTED" });
        set.add(participant.id);
        state.upvotesByMessageId.set(msg.id, set);

        msg.upvotes += 1;
        io.to(roomForEvent(payload.code)).emit("event:message:updated", msg);
        io.to(roomForMod(payload.code)).emit("mod:message:updated", msg);

        return ack({ ok: true, messageId: msg.id, upvotes: msg.upvotes });
      }
    );

    function updateMessageStatus(
      payload: ModUpdateMessagePayload,
      nextStatus: ModerationStatus,
      ack: (res: ModUpdateMessageAck) => void
    ) {
      const state = mustGetState(payload.code);
      if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });
      if (payload.hostKey !== state.hostKey) return ack({ ok: false, error: "UNAUTHORIZED" });

      const msg = state.messages.find((m) => m.id === payload.messageId);
      if (!msg) return ack({ ok: false, error: "MESSAGE_NOT_FOUND" });

      const prev = msg.status;
      msg.status = nextStatus;

      io.to(roomForMod(payload.code)).emit("mod:message:updated", msg);
      if (prev === "pending" || nextStatus === "pending") emitPendingCount(io, payload.code, state);
      emitVisibilityChange(io, payload.code, prev, nextStatus, msg);

      return ack({ ok: true, message: msg });
    }

    socket.on("mod:message:approve", (payload: ModUpdateMessagePayload, ack: (res: ModUpdateMessageAck) => void) => {
      updateMessageStatus(payload, "approved", ack);
    });

    socket.on("mod:message:hide", (payload: ModUpdateMessagePayload, ack: (res: ModUpdateMessageAck) => void) => {
      updateMessageStatus(payload, "hidden", ack);
    });

    socket.on(
      "mod:event:updateSettings",
      (payload: ModUpdateSettingsPayload, ack: (res: ModUpdateSettingsAck) => void) => {
        const state = mustGetState(payload.code);
        if (!state) return ack({ ok: false, error: "EVENT_NOT_FOUND" });
        if (payload.hostKey !== state.hostKey) return ack({ ok: false, error: "UNAUTHORIZED" });

        const parsed = z
          .object({
            requireLogin: z.boolean().optional(),
            preModeration: z.boolean().optional(),
            rateLimit: z
              .object({
                windowMs: z.number().int().min(1000).max(120_000).optional(),
                maxMessagesPerToken: z.number().int().min(1).max(50).optional(),
                maxMessagesPerIp: z.number().int().min(1).max(200).optional()
              })
              .optional()
          })
          .safeParse(payload.settings);

        if (!parsed.success) return ack({ ok: false, error: "INVALID_SETTINGS" });

        if (typeof parsed.data.requireLogin === "boolean") state.event.settings.requireLogin = parsed.data.requireLogin;
        if (typeof parsed.data.preModeration === "boolean") state.event.settings.preModeration = parsed.data.preModeration;
        if (parsed.data.rateLimit) {
          const rl = parsed.data.rateLimit;
          if (typeof rl.windowMs === "number") state.event.settings.rateLimit.windowMs = rl.windowMs;
          if (typeof rl.maxMessagesPerToken === "number") state.event.settings.rateLimit.maxMessagesPerToken = rl.maxMessagesPerToken;
          if (typeof rl.maxMessagesPerIp === "number") state.event.settings.rateLimit.maxMessagesPerIp = rl.maxMessagesPerIp;
        }

        io.to(roomForMod(payload.code)).emit("mod:event:updated", state.event);
        return ack({ ok: true, event: state.event });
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
