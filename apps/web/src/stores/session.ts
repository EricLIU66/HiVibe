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

export const useSessionStore = defineStore("session", {
  state: () => ({
    socket: null as Socket<ServerToClientEvents, ClientToServerEvents> | null,
    connected: false,
    event: null as Event | null,
    participant: null as Participant | null,
    messages: [] as Message[],
    lastError: null as string | null
  }),
  actions: {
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
      });
      socket.on("event:message:updated", (message) => {
        const idx = this.messages.findIndex((m) => m.id === message.id);
        if (idx >= 0) this.messages[idx] = message;
      });

      this.socket = socket;
      return socket;
    },

    async joinEvent(code: string, displayName: string) {
      const socket = this.ensureSocket();
      const trimmedCode = code.trim().toUpperCase();

      const existingToken = localStorage.getItem(tokenKey(trimmedCode)) ?? undefined;
      const payload: JoinEventPayload = { code: trimmedCode, displayName: displayName.trim(), token: existingToken };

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
      localStorage.setItem(tokenKey(trimmedCode), res.participant.token);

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
    }
  }
});
