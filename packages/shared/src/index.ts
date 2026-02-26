export type EventCode = string;

export type ParticipantToken = string;

export type HostKey = string;

export type RateLimitSettings = {
  windowMs: number;
  maxMessagesPerToken: number;
  maxMessagesPerIp: number;
};

export type MessageKind = "wall" | "question";

export type ModerationStatus = "pending" | "approved" | "hidden";

export type Message = {
  id: string;
  eventCode: EventCode;
  kind: MessageKind;
  content: string;
  status: ModerationStatus;
  upvotes: number;
  createdAt: number;
  createdBy: {
    participantId: string;
    displayName: string;
  };
};

export type EventSettings = {
  requireLogin: boolean;
  preModeration: boolean;
  rateLimit: RateLimitSettings;
};

export type Event = {
  code: EventCode;
  title: string;
  settings: EventSettings;
  createdAt: number;
};

export type JoinEventPayload = {
  code: EventCode;
  displayName: string;
  token?: ParticipantToken;
};

export type ModJoinPayload = {
  code: EventCode;
  hostKey: HostKey;
};

export type ModJoinAck =
  | {
      ok: true;
      event: Event;
      messages: Message[];
      pendingCount: number;
    }
  | { ok: false; error: "EVENT_NOT_FOUND" | "UNAUTHORIZED" | "RATE_LIMITED" };

export type ModUpdateSettingsPayload = {
  code: EventCode;
  hostKey: HostKey;
  settings: Partial<{
    requireLogin: boolean;
    preModeration: boolean;
    rateLimit: Partial<RateLimitSettings>;
  }>;
};

export type ModUpdateSettingsAck =
  | { ok: true; event: Event }
  | { ok: false; error: "EVENT_NOT_FOUND" | "UNAUTHORIZED" | "INVALID_SETTINGS" };

export type JoinEventAck =
  | {
      ok: true;
      event: Event;
      participant: {
        id: string;
        displayName: string;
        token: ParticipantToken;
      };
      messages: Message[];
    }
  | {
      ok: false;
      error:
        | "EVENT_NOT_FOUND"
        | "LOGIN_REQUIRED"
        | "RATE_LIMITED"
        | "INVALID_DISPLAY_NAME";
    };

export type CreateMessagePayload = {
  code: EventCode;
  token: ParticipantToken;
  kind: MessageKind;
  content: string;
};

export type CreateMessageAck =
  | { ok: true; message: Message }
  | {
      ok: false;
      error:
        | "UNAUTHORIZED"
        | "EVENT_NOT_FOUND"
        | "RATE_LIMITED"
        | "CONTENT_BLOCKED"
        | "INVALID_CONTENT";
    };

export type UpvoteMessagePayload = {
  code: EventCode;
  token: ParticipantToken;
  messageId: string;
};

export type ModUpdateMessagePayload = {
  code: EventCode;
  hostKey: HostKey;
  messageId: string;
};

export type ModUpdateMessageAck =
  | { ok: true; message: Message }
  | { ok: false; error: "EVENT_NOT_FOUND" | "UNAUTHORIZED" | "MESSAGE_NOT_FOUND" };

export type UpvoteMessageAck =
  | { ok: true; messageId: string; upvotes: number }
  | {
      ok: false;
      error: "UNAUTHORIZED" | "EVENT_NOT_FOUND" | "MESSAGE_NOT_FOUND" | "ALREADY_UPVOTED";
    };

export type ServerToClientEvents = {
  "event:message:created": (message: Message) => void;
  "event:message:updated": (message: Message) => void;

  "mod:message:created": (message: Message) => void;
  "mod:message:updated": (message: Message) => void;

  "mod:pendingCount": (payload: { code: EventCode; pendingCount: number }) => void;
  "mod:event:updated": (event: Event) => void;
};

export type ClientToServerEvents = {
  "event:join": (payload: JoinEventPayload, ack: (res: JoinEventAck) => void) => void;
  "mod:join": (payload: ModJoinPayload, ack: (res: ModJoinAck) => void) => void;
  "message:create": (payload: CreateMessagePayload, ack: (res: CreateMessageAck) => void) => void;
  "message:upvote": (payload: UpvoteMessagePayload, ack: (res: UpvoteMessageAck) => void) => void;

  "mod:message:approve": (
    payload: ModUpdateMessagePayload,
    ack: (res: ModUpdateMessageAck) => void
  ) => void;
  "mod:message:hide": (
    payload: ModUpdateMessagePayload,
    ack: (res: ModUpdateMessageAck) => void
  ) => void;

  "mod:event:updateSettings": (
    payload: ModUpdateSettingsPayload,
    ack: (res: ModUpdateSettingsAck) => void
  ) => void;
};
