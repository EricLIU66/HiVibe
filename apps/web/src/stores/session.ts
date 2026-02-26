import { defineStore } from "pinia";
import { io, type Socket } from "socket.io-client";

import type {
  ClientToServerEvents,
  CreateMessageAck,
  CreateMessagePayload,
  Event,
  JoinEventAck,
  JoinEventPayload,
  Message,
  MessageKind,
  ModJoinAck,
  ModJoinPayload,
  ModUpdateMessageAck,
  ModUpdateMessagePayload,
  ModUpdateSettingsAck,
  ModUpdateSettingsPayload,
  RateLimitSettings,
  ParticipantToken,
  ServerToClientEvents,
  UpvoteMessageAck,
  UpvoteMessagePayload
} from "@hivibe/shared";
import { API_URL } from "../config";

type Participant = {
  id: string;
  displayName: string;
  token: ParticipantToken;
};

function tokenKey(code: string) {
  return `hivibe:token:${code}`;
}

function displayNameKey(code: string) {
  return `hivibe:displayName:${code}`;
}

function myMessagesKey(code: string, token: ParticipantToken) {
  return `hivibe:myMessages:${code}:${token}`;
}

function safeParseMessages(raw: string | null): Message[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    // Best-effort: trust shape from our own writes.
    return parsed as Message[];
  } catch {
    return [];
  }
}

export const useSessionStore = defineStore("session", {
  state: () => ({
    socket: null as Socket<ServerToClientEvents, ClientToServerEvents> | null,
    connected: false,
    event: null as Event | null,
    participant: null as Participant | null,
    messages: [] as Message[],
    myMessages: [] as Message[],
    modEvent: null as Event | null,
    modMessages: [] as Message[],
    modPendingCount: 0,
    lastError: null as string | null
  }),
  actions: {
    persistMyMessages() {
      if (!this.event || !this.participant) return;
      const key = myMessagesKey(this.event.code, this.participant.token);
      const trimmed = this.myMessages
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 200);
      localStorage.setItem(key, JSON.stringify(trimmed));
    },

    ensureSocket() {
      if (this.socket) return this.socket;

      const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(API_URL, {
        transports: ["websocket"]
      });

      socket.on("connect", () => {
        this.connected = true;
      });
      socket.on("disconnect", () => {
        this.connected = false;
      });
      socket.on("event:message:created", (message) => {
        this.messages.push(message);

        const myIdx = this.myMessages.findIndex((m) => m.id === message.id);
        if (myIdx >= 0) {
          this.myMessages[myIdx] = message;
          this.persistMyMessages();
        }
      });
      socket.on("event:message:updated", (message) => {
        const idx = this.messages.findIndex((m) => m.id === message.id);
        if (idx >= 0) this.messages[idx] = message;

        const myIdx = this.myMessages.findIndex((m) => m.id === message.id);
        if (myIdx >= 0) {
          this.myMessages[myIdx] = message;
          this.persistMyMessages();
        }
      });

      socket.on("mod:message:created", (message) => {
        this.modMessages.push(message);
      });
      socket.on("mod:message:updated", (message) => {
        const idx = this.modMessages.findIndex((m) => m.id === message.id);
        if (idx >= 0) this.modMessages[idx] = message;
      });
      socket.on("mod:pendingCount", (payload) => {
        if (this.modEvent?.code === payload.code) this.modPendingCount = payload.pendingCount;
      });
      socket.on("mod:event:updated", (event) => {
        if (this.modEvent?.code === event.code) this.modEvent = event;
        if (this.event?.code === event.code) this.event = event;
      });

      this.socket = socket;
      return socket;
    },

    async joinEvent(code: string, displayName: string) {
      const socket = this.ensureSocket();
      const trimmedCode = code.trim().toUpperCase();

      const requestedName = displayName.trim();

      const storedName = sessionStorage.getItem(displayNameKey(trimmedCode));
      const storedToken = sessionStorage.getItem(tokenKey(trimmedCode));

      // If user types a different name in the same tab, treat it as a new session.
      if (storedToken && storedName && storedName !== requestedName) {
        sessionStorage.removeItem(tokenKey(trimmedCode));
      }

      const existingToken = sessionStorage.getItem(tokenKey(trimmedCode)) ?? undefined;
      const payload: JoinEventPayload = { code: trimmedCode, displayName: requestedName, token: existingToken };

      const res = await new Promise<JoinEventAck>((resolve) => {
        socket.emit("event:join", payload, (ack) => resolve(ack));
      });

      if (!res.ok) {
        this.lastError = res.error;
        return { ok: false as const, error: res.error };
      }

      this.lastError = null;
      this.event = res.event;
      this.participant = res.participant;
      this.messages = res.messages;

      // sessionStorage is per-tab -> lets multiple users join in different tabs.
      sessionStorage.setItem(tokenKey(trimmedCode), res.participant.token);
      sessionStorage.setItem(displayNameKey(trimmedCode), res.participant.displayName);

      this.myMessages = safeParseMessages(localStorage.getItem(myMessagesKey(trimmedCode, res.participant.token)));

      return { ok: true as const };
    },

    async createMessage(kind: MessageKind, content: string): Promise<CreateMessageAck> {
      if (!this.socket || !this.event || !this.participant) {
        return { ok: false, error: "UNAUTHORIZED" };
      }

      const payload: CreateMessagePayload = {
        code: this.event.code,
        token: this.participant.token,
        kind,
        content
      };

      return await new Promise<CreateMessageAck>((resolve) => {
        this.socket!.emit("message:create", payload, (ack) => resolve(ack));
      });
    },

    async createMyMessage(kind: MessageKind, content: string): Promise<CreateMessageAck> {
      const ack = await this.createMessage(kind, content);
      if (ack.ok) {
        this.myMessages.unshift(ack.message);
        this.persistMyMessages();
      }
      return ack;
    },

    async upvoteMessage(messageId: string): Promise<UpvoteMessageAck> {
      if (!this.socket || !this.event || !this.participant) {
        return { ok: false, error: "UNAUTHORIZED" };
      }

      const payload: UpvoteMessagePayload = {
        code: this.event.code,
        token: this.participant.token,
        messageId
      };

      return await new Promise<UpvoteMessageAck>((resolve) => {
        this.socket!.emit("message:upvote", payload, (ack) => resolve(ack));
      });
    },

    async modJoin(code: string, hostKey: string): Promise<ModJoinAck> {
      const socket = this.ensureSocket();
      const payload: ModJoinPayload = { code: code.trim().toUpperCase(), hostKey: hostKey.trim() };

      const res = await new Promise<ModJoinAck>((resolve) => {
        socket.emit("mod:join", payload, (ack) => resolve(ack));
      });

      if (!res.ok) return res;

      this.modEvent = res.event;
      this.modMessages = res.messages;
      this.modPendingCount = res.pendingCount;
      return res;
    },

    async approveMessage(code: string, hostKey: string, messageId: string): Promise<ModUpdateMessageAck> {
      if (!this.socket) return { ok: false, error: "UNAUTHORIZED" };
      const payload: ModUpdateMessagePayload = { code: code.trim().toUpperCase(), hostKey: hostKey.trim(), messageId };
      return await new Promise<ModUpdateMessageAck>((resolve) => {
        this.socket!.emit("mod:message:approve", payload, (ack) => resolve(ack));
      });
    },

    async hideMessage(code: string, hostKey: string, messageId: string): Promise<ModUpdateMessageAck> {
      if (!this.socket) return { ok: false, error: "UNAUTHORIZED" };
      const payload: ModUpdateMessagePayload = { code: code.trim().toUpperCase(), hostKey: hostKey.trim(), messageId };
      return await new Promise<ModUpdateMessageAck>((resolve) => {
        this.socket!.emit("mod:message:hide", payload, (ack) => resolve(ack));
      });
    },

    async updateEventSettings(
      code: string,
      hostKey: string,
      settings: Partial<{ requireLogin: boolean; preModeration: boolean; rateLimit: Partial<RateLimitSettings> }>
    ): Promise<ModUpdateSettingsAck> {
      if (!this.socket) return { ok: false, error: "UNAUTHORIZED" } as const;
      const payload: ModUpdateSettingsPayload = { code: code.trim().toUpperCase(), hostKey: hostKey.trim(), settings };
      return await new Promise<ModUpdateSettingsAck>((resolve) => {
        this.socket!.emit("mod:event:updateSettings", payload, (ack) => resolve(ack));
      });
    }
  }
});
