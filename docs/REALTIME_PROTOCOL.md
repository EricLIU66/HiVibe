# Realtime Protocol (Socket.IO)

All client writes use acks.

## Client -> Server

- `event:join` (`JoinEventPayload`) -> `JoinEventAck`
- `mod:join` (`ModJoinPayload`) -> `ModJoinAck`
- `message:create` (`CreateMessagePayload`) -> `CreateMessageAck`
- `message:upvote` (`UpvoteMessagePayload`) -> `UpvoteMessageAck`
- `mod:message:approve` (`ModUpdateMessagePayload`) -> `ModUpdateMessageAck`
- `mod:message:hide` (`ModUpdateMessagePayload`) -> `ModUpdateMessageAck`
- `mod:event:updateSettings` (`ModUpdateSettingsPayload`) -> `ModUpdateSettingsAck`

## Server -> Client

- `event:message:created` (`Message`)
- `event:message:updated` (`Message`)

Moderator stream (includes `pending`):

- `mod:message:created` (`Message`)
- `mod:message:updated` (`Message`)

Moderator metadata:

- `mod:pendingCount` (`{ code, pendingCount }`)
- `mod:event:updated` (`Event`)

## Rooms

- Event room: `event:{code}`
- Mod room: `event:{code}:mod`

## Error Semantics

- Prefer explicit, stable error codes (string unions in `@hivibe/shared`).
- Do not leak internal errors over socket; map to one of the documented codes.
