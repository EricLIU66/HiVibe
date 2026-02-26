export type EventCode = string;

export type ParticipantToken = string;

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

export type UpvoteMessageAck =
  | { ok: true; messageId: string; upvotes: number }
  | {
      ok: false;
      error: "UNAUTHORIZED" | "EVENT_NOT_FOUND" | "MESSAGE_NOT_FOUND" | "ALREADY_UPVOTED";
    };

export type ServerToClientEvents = {
  "event:message:created": (message: Message) => void;
  "event:message:updated": (message: Message) => void;
};

export type ClientToServerEvents = {
  "event:join": (payload: JoinEventPayload, ack: (res: JoinEventAck) => void) => void;
  "message:create": (payload: CreateMessagePayload, ack: (res: CreateMessageAck) => void) => void;
  "message:upvote": (payload: UpvoteMessagePayload, ack: (res: UpvoteMessageAck) => void) => void;
};
