# Local Development

## Install

```bash
npm install
```

## Run

API:

```bash
npm run dev:api
```

Web:

```bash
npm run dev:web
```

## Creating an Event

`POST http://localhost:5174/api/events`

Body:

```json
{
  "title": "My Event",
  "settings": {
    "requireLogin": false,
    "preModeration": false,
    "rateLimit": {
      "windowMs": 10000,
      "maxMessagesPerToken": 4,
      "maxMessagesPerIp": 12
    }
  }
}
```

Response includes `hostKey` for moderation actions and settings updates.

## Big Screen

Open `http://localhost:5173/screen/{CODE}` to show the approved message stream as right-to-left flowing overlay for a projector / big display.

## Participant Page

Participants use `http://localhost:5173/e/{CODE}` to send messages and view *their own* message history (including `pending/approved/hidden`).
