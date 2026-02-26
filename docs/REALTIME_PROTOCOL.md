# Realtime Protocol (Socket.IO)

All client writes use acks.

## Client -> Server

- `event:join` (`JoinEventPayload`) -> `JoinEventAck`
- `message:create` (`CreateMessagePayload`) -> `CreateMessageAck`
- `message:upvote` (`UpvoteMessagePayload`) -> `UpvoteMessageAck`

## Server -> Client

- `event:message:created` (`Message`)
- `event:message:updated` (`Message`)

## Rooms

- Event room: `event:{code}`

## Error Semantics

- Prefer explicit, stable error codes (string unions in `@hivibe/shared`).
- Do not leak internal errors over socket; map to one of the documented codes.
